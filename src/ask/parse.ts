import { applyChanges, type Business, type Change, type Product, type Weekday } from "@/engine";
import { checkChanges } from "./schema";

export type Reading = { ok: true; changes: Change[] } | { ok: false; message: string };

/**
 * Reads a question without any language model. It covers the common ways people say these things,
 * keeps the site working when the AI limit is reached, and is the baseline the AI must beat.
 */
const NUMBER: Record<string, number> = { a: 1, an: 1, another: 1, single: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM = String.raw`(?:\d+(?:\.\d+)?|${Object.keys(NUMBER).sort((a, b) => b.length - a.length).join("|")})`;
const num = (s: string | undefined) => (s === undefined ? NaN : (NUMBER[s] ?? Number(s)));

const UP = /\b(rais\w*|increas\w*|put up|bump\w*|hik\w*|higher|more expensive|charge more|up|lift\w*)\b/;
const DOWN = /\b(cut\w*|lower\w*|reduc\w*|drop\w*|decreas\w*|discount\w*|cheaper|less expensive|charge less|down|slash\w*|off|sale)\b/;
const STAFF = String.raw`(?:staff|employees?|workers?|people|persons?|baristas?|cashiers?|stylists?|servers?|waiters?|hairdressers?|assistants?|helpers?|hands?|clerks?|cooks?|bakers?|barbers?|team members?)`;
const VERB = /\b(rais|increas|put up|bump|hik|cut|lower|reduc|drop|decreas|discount|slash|charge|sell|add|offer|introduc|hire|fire|lose|let go|remov|stop|open|clos|stay|bak|prepar|mak|stock|order|doubl|halv|halve|halving|run|have|work|employ|serve|get rid|discontinu|launch|start|lift|make|shut|need|use|skip|take|put|start|knock)/;
const DAY: [RegExp, Weekday[]][] = [
  [/\bsun(day)?s?\b/, [0]], [/\bmon(day)?s?\b/, [1]], [/\btue(s|sday)?s?\b/, [2]], [/\bwed(nesday)?s?\b/, [3]],
  [/\bthu(r|rs|rsday)?s?\b/, [4]], [/\bfri(day)?s?\b/, [5]], [/\bsat(urday)?s?\b/, [6]], [/\bweekends?\b/, [6, 0]], [/\bweekdays?\b/, [1, 2, 3, 4, 5]],
];
export const SCOPE = "Foreshop can test prices, opening hours, staff, stock and products. Try “raise coffee prices by 10%” or “open on Sundays”.";

function daysIn(t: string): Weekday[] {
  const range = t.match(/\b(mon|tue|wed|thu|fri|sat|sun)\w*\s*(?:-|–|to|through)\s*(mon|tue|wed|thu|fri|sat|sun)/);
  if (range) {
    const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    const a = names.indexOf(range[1]!), b = names.indexOf(range[2]!);
    return Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => ((a + i) % 7) as Weekday);
  }
  return [...new Set(DAY.flatMap(([r, d]) => (r.test(t) ? d : [])))];
}

const stem = (w: string) => w.replace(/(?<=..)(ies)$/, "y").replace(/(?<=[^s]{2})(?:es|s)$/, "").replace(/(?<=..)e$/, "");
/** Words too common to identify a product on their own. */
const COMMON = new Set(["and", "the", "fresh", "ready", "all", "hot", "cold", "day", "our", "price", "slice", "loaf"]);

function productsIn(t: string, b: Business): Product[] {
  const words = t.split(/[^a-z0-9à-ÿ]+/).filter(Boolean).map(stem);
  const scored = b.products.map((p) => {
    const name = p.name.toLowerCase().split(/[^a-z0-9à-ÿ]+/).filter(Boolean).map(stem);
    const key = name.filter((w) => !COMMON.has(w));
    const hits = (key.length ? key : name).filter((w) => words.includes(w)).length;
    return { p, hits, full: name.every((w) => words.includes(w)) };
  });
  const full = scored.filter((s) => s.full);
  if (full.length) return full.map((s) => s.p);
  const some = scored.filter((s) => s.hits > 0);
  if (some.length) return some.map((s) => s.p);
  // "Coffee" should find a flat white even though the name never says so.
  if (/\bcoffees?\b|\bdrinks?\b|\bespresso\b/.test(t)) return b.products.filter((p) => /coffee|white|latte|cappuccino|espresso|americano|mocha|brew|tea|drink|juice/i.test(p.name) && (!/\bcoffee/.test(t) || !/tea|juice|drink/i.test(p.name)));
  if (/\bpastr|\bbak(ed|ery)\b/.test(t)) return b.products.filter((p) => /croissant|cake|muffin|pastr|bun|loaf|bread|scone|cookie/i.test(p.name));
  return [];
}

function clockTime(raw: string | undefined, half: string | undefined, role: "open" | "close"): number {
  if (!raw) return NaN;
  if (raw === "midnight") return role === "close" ? 24 : 0;
  if (raw === "noon") return 12;
  const [h = "0", m = "0"] = raw.split(/[:.]/);
  let hour = NUMBER[h] ?? Number(h);
  const minutes = Number(m) / 60;
  if (half?.startsWith("p") && hour < 12) hour += 12;
  else if (half?.startsWith("a") && hour === 12) hour = 0;
  else if (!half && hour <= 12) {
    // "Until 8" means evening, "from 6" means morning.
    if (role === "close" && hour < 12) hour += 12;
    if (role === "open" && hour < 5) hour += 12;
  }
  return hour + minutes;
}
const TIME = String.raw`(midnight|noon|\d{1,2}(?:[:.]\d{2})?|${Object.keys(NUMBER).slice(3).join("|")})\s*(a\.?m\.?|p\.?m\.?)?`;

function hoursChange(t: string, b: Business): Change[] {
  const asked = daysIn(t);
  const open = b.open.flatMap((h, d) => (h ? [d as Weekday] : []));
  const typical = b.open[open[Math.floor(open.length / 2)] ?? 1] ?? { from: 9, to: 17 };
  const days = asked.length ? asked : open;

  const allDay = /\b(24 hours|24\/7|around the clock|all night)\b/.test(t);
  const between = allDay ? null : t.match(new RegExp(String.raw`\b(?:from|between|open)?\s*${TIME}\s*(?:to|until|till|and|-|–)\s*${TIME}`));
  const until = t.match(new RegExp(String.raw`\b(?:until|till|til|clos(?:e|ed|es|ing) at|shut at|close by)\s*${TIME}`));
  const from = t.match(new RegExp(String.raw`\b(?:open(?:ing)? (?:up )?(?:at|from)|start(?:ing)? at|from)\s*${TIME}`));
  const moreLater = t.match(new RegExp(String.raw`(${NUM}|half an?)\s*(hours?|minutes?)\s*(longer|later|more|extra|earlier|early|late)`)) ?? t.match(new RegExp(String.raw`(?:extra|more)\s+(${NUM}|half an?)?\s*(hours?)`));

  const each = days.map((d) => {
    const now = b.open[d] ?? typical;
    let next = { ...now };
    if (allDay) next = { from: 0, to: 24 };
    else if (between) next = { from: clockTime(between[1], between[2] ?? (between[4]?.startsWith("a") ? "a" : undefined), "open"), to: clockTime(between[3], between[4], "close") };
    else {
      if (until) next.to = clockTime(until[1], until[2], "close");
      if (from && !until) next.from = clockTime(from[1], from[2], "open");
      if (!until && !from && moreLater) {
        const amount = (moreLater[1]?.startsWith("half") ? 0.5 : num(moreLater[1] ?? "one")) / (moreLater[2]?.startsWith("min") ? 60 : 1);
        const closing = /\bclos|shut/.test(t);
        if (moreLater[3]?.startsWith("earl")) { if (closing) next.to -= amount; else next.from -= amount; }
        else if (/\bopen\b.*\blater\b/.test(t) && !/stay|keep/.test(t) && !closing) next.from += amount;
        else next.to += amount;
      }
    }
    return { d, ...next, same: b.open[d] !== null && next.from === now.from && next.to === now.to };
  }).filter((x) => !x.same && Number.isFinite(x.from) && Number.isFinite(x.to) && x.to > x.from);

  const groups = new Map<string, Change & { type: "hours" }>();
  for (const x of each) {
    const key = `${x.from}-${x.to}`;
    const g = groups.get(key) ?? { type: "hours", days: [], from: Math.max(0, x.from), to: Math.min(24, x.to) };
    g.days.push(x.d);
    groups.set(key, g);
  }
  return [...groups.values()];
}

function staffChange(t: string, b: Business): Change[] {
  const now = b.staff.count;
  const set = (count: number): Change[] => (Number.isFinite(count) && count >= 1 && count !== now ? [{ type: "staff", count }] : []);
  const who = `(?:more |extra |additional |other |new |fewer |less )?(?:\\w+ )?${STAFF}`;
  const n = num(t.match(new RegExp(`\\b(${NUM})\\s+(?:more |extra |additional |new |fewer |less )?(?:full-time |part-time )?${STAFF}`))?.[1] ?? t.match(new RegExp(`${STAFF}.*?\\bto\\s+(${NUM})\\b`))?.[1]);
  const amount = Number.isFinite(n) ? n : 1;
  const less = /\b(fewer|less|fire|firing|lose|losing|let go|lay off|cut|reduc\w*|remov\w*|without|drop|minus)\b/.test(t);
  if (/\bmyself\b|\bon my own\b|\bsingle\b|\bonly one\b|\bjust one\b|\bjust me\b/.test(t)) return set(1);
  if (/\b(to|with|have|only|just)\s+(only |just )?\S+\s+(?!more|extra|additional|fewer|less)/.test(t) && Number.isFinite(n) && !/\b(more|extra|another|additional|fewer|less|hire|add|fire|lose|let go|remove)\b/.test(t)) return set(n);
  if (new RegExp(`${STAFF}.*\\bto\\s+${NUM}\\b`).test(t)) return set(n);
  if (/\bdoubl/.test(t)) return set(now * 2);
  if (less) return set(Math.max(1, now - amount));
  if (/\b(more|extra|another|additional|hire|hiring|add\w*|new|second|third|increase|employ|need|get)\b/.test(t) || new RegExp(`^${who}`).test(t)) return set(now + (/\b(second|third)\b/.test(t) && !Number.isFinite(n) ? 1 : amount));
  return Number.isFinite(n) ? set(n) : [];
}

const percentIn = (t: string) => {
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pct)/);
  if (m) return Number(m[1]);
  const w = t.match(new RegExp(`\\b(${NUM})\\s+(?:percent|per cent)`));
  if (w) return num(w[1]);
  if (/\bhalf as (many|much)( again)?\b/.test(t)) return /again|more/.test(t) ? 50 : -50;
  const part = t.match(/\b(?:a|one)\s+(third|quarter|fifth|tenth)\b/);
  if (part) return { third: 33, quarter: 25, fifth: 20, tenth: 10 }[part[1]!]!;
  return /\bdoubl/.test(t) ? 100 : /\btripl/.test(t) ? 200 : /\bhalf|halv|halve/.test(t) ? -50 : NaN;
};
const amountIn = (t: string) => {
  const m = t.match(/[$€£₱¥₹]\s*(\d+(?:\.\d+)?)/) ?? t.match(/\b(\d+(?:\.\d+)?)\s*(?:dollars?|euros?|pounds?|pesos?|bucks)/);
  if (m) return Number(m[1]);
  const c = t.match(/\b(\d+)\s*(?:cents?|c|p|pence)\b/);
  if (c) return Number(c[1]) / 100;
  return /\b(?:a|one) (?:dollar|euro|pound|buck)\b/.test(t) ? 1 : NaN;
};

function priceChange(t: string, b: Business): Change[] | string {
  const found = productsIn(t, b);
  const pct = percentIn(t), amount = amountIn(t);
  const down = DOWN.test(t) && !/\bcharge more|\bmore expensive/.test(t);
  const up = UP.test(t) || (/\bmore\b/.test(t) && !down);
  const sign = down && !/\brais|increas|put up\b/.test(t) ? -1 : 1;

  if (Number.isFinite(pct)) {
    const percent = pct < 0 ? pct : sign * pct;
    return found.length ? found.map((p) => ({ type: "price", product: p.id, percent })) : [{ type: "price", product: "all", percent }];
  }
  if (Number.isFinite(amount)) {
    const list = found.length ? found : b.products;
    const exact = /\b(to|for|at|charge)\s*(?:only |just )?[$€£₱¥₹]?\s*\d/.test(t) && !/\bby\b/.test(t) && !/\d\s*(?:\w+\s+)?(more|less|off|extra)\b/.test(t) && !/\bmore for\b/.test(t) && !/\b(up|down)\b(?!.*\bto\b)/.test(t);
    if (exact && !found.length) return "Which product should that price apply to? Name it as it appears on the price board.";
    return list.map((p) => ({ type: "priceTo", product: p.id, price: Math.round(Math.max(0.05, exact ? amount : p.price + sign * amount) * 100) / 100 }));
  }
  const bare = t.match(/\b(?:to|them|it|at)\s+(\d+(?:\.\d+)?)\b/);
  if (bare && found.length) return found.map((p) => ({ type: "priceTo", product: p.id, price: Number(bare[1]) }));
  if (up || down) return "By how much? For example “by 10%” or “by 50 cents”.";
  return [];
}

function stockChange(t: string, b: Business): Change[] {
  const found = productsIn(t, b).filter((p) => p.dailyStock !== null);
  const less = /\b(less|fewer|cut|reduc\w*|halv\w*)\b/.test(t) && !/again/.test(t);
  const pct = percentIn(t);
  const units = num(t.match(new RegExp(`\\b(${NUM})\\s+(?:more|extra|additional|fewer|less)\\b`))?.[1]);
  const list = found.length ? found.map((p) => p.id) : ["all"];
  if (Number.isFinite(pct)) return list.map((product) => ({ type: "stock", product, percent: pct < 0 ? pct : less ? -pct : pct }));
  if (Number.isFinite(units) && found.length) return found.map((p) => ({ type: "stock", product: p.id, percent: Math.round(((less ? -units : units) / Math.max(1, p.dailyStock ?? 1)) * 100) }));
  return list.map((product) => ({ type: "stock", product, percent: less ? -25 : 25 }));
}

function addProduct(t: string, b: Business, original: string): Change[] | string {
  const m = t.match(/\b(?:add|sell|offer|introduce|launch|start selling|serve|start serving|start offering)\s+(?:a |an |some |the |new |our own )*(.+?)(?:\s+(?:for|at|priced at|costing)\s+[$€£₱¥₹]?\s*(\d+(?:\.\d+)?).*|\s+to the menu.*|$)/);
  const menu = t.match(/\bput\s+(?:a|an|some)?\s*[$€£₱¥₹]\s*(\d+(?:\.\d+)?)\s+(.+?)\s+on (?:the|our) menu/);
  if (menu) return addProduct(`sell ${menu[2]} for ${menu[1]}`, b, original);
  if (!m?.[1]) return [];
  const name = m[1].replace(/\s+(to|on) (the|our) menu.*$/, "").replace(/[?.!]+$/, "").trim();
  if (!name || name.length > 40 || name.split(" ").length > 4) return [];
  const amount = m[2] ? Number(m[2]) : amountIn(t);
  if (!Number.isFinite(amount)) return `What would ${name} cost? For example “sell ${name} for ${b.currency}${(b.products[0]?.price ?? 4).toFixed(2)}”.`;
  const cost = t.match(/(?:cost(?:s|ing)?(?: me| us)?|make for)\s*[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)(?!.*\bfor\b)/);
  // Without a cost, use the shop's own typical share of the price.
  const share = b.products.reduce((s, p) => s + p.unitCost / Math.max(0.01, p.price), 0) / Math.max(1, b.products.length);
  const unitCost = cost && Number(cost[1]) < amount ? Number(cost[1]) : Math.round(amount * share * 100) / 100;
  const at = original.toLowerCase().indexOf(name);
  const shown = at >= 0 ? original.slice(at, at + name.length) : name;
  return [{ type: "addProduct", name: shown.replace(/(^|\s)\S/g, (x) => x.toUpperCase()), price: amount, unitCost }];
}

function readClause(t: string, b: Business, original: string): Change[] | string {
  const staffWord = new RegExp(`\\b${STAFF}\\b`).test(t) || /\b(myself|on my own|just me)\b/.test(t);
  const priceWord = /\b(pric\w*|charge|cost|expensive|cheap|cheaper|discount\w*)\b|%\s*off|\boff\b/.test(t);
  const hoursWord = /\b(open\w*|clos\w*|shut|hours?|until|till|stay|earlier|later|early|start(ing)? at)\b/.test(t) || (daysIn(t).length > 0 && /\d\s*(am|pm)?\s*(to|-|–)\s*\d/.test(t)) || /24\/7/.test(t);
  const found = productsIn(t, b);

  if (/\b(stop selling|stop stocking|stop serving|stop making|stop offering|get rid of|discontinu\w*|no longer sell|remove|take\b.*\boff the menu|drop)\b/.test(t) && found.length && (!priceWord || /off the menu/.test(t)) && !Number.isFinite(percentIn(t)) && !Number.isFinite(amountIn(t))) {
    return found.map((p) => ({ type: "removeProduct", product: p.id }));
  }
  if (staffWord && !priceWord) { const s = staffChange(t, b); if (s.length) return s; }
  if (/\b(clos\w*|shut|not open|don'?t open|stop opening|day off|skip)\b/.test(t) && daysIn(t).length && !/\b(at|until|till|by|earlier|later|early|hours?)\b/.test(t)) {
    const days = daysIn(t).filter((d) => b.open[d]);
    return days.length ? [{ type: "close", days }] : "The shop is already closed then.";
  }
  if (hoursWord && !priceWord) { const h = hoursChange(t, b); if (h.length) return h; }
  if (!priceWord && found.some((p) => p.dailyStock !== null) && /\b(bak\w*|prepar\w*|mak\w*|stock\w*|order\w*|produc\w*|doubl\w*|halv\w*|more|fewer|less|extra|running out|run out)\b/.test(t) && !Number.isFinite(amountIn(t))) return stockChange(t, b);
  if (!priceWord && /\b(bak\w*|prepar\w*|stock\w*)\b/.test(t) && /\b(more|less|fewer|%|everything)/.test(t)) return stockChange(t, b);
  if (!found.length && /\b(add|sell|offer|introduc\w*|launch|serve|serving|on the menu)\b/.test(t) && !/\bprices?\b/.test(t)) { const a = addProduct(t, b, original); if (typeof a === "string" || a.length) return a; }
  if (priceWord || Number.isFinite(percentIn(t)) || (found.length && Number.isFinite(amountIn(t)))) return priceChange(t, b);
  return [];
}

export function parseQuestion(text: string, b: Business): Reading {
  const original = text.trim().replace(/\s+/g, " ");
  if (original.length < 3) return { ok: false, message: "Type the change you are thinking about, such as “raise all prices by 10%”." };
  const t = original.toLowerCase().replace(/[’‘]/g, "'").replace(/^(what if|what happens if|what would happen if|should|could|can|how about|suppose|imagine|if)\s+(i|we|you)?\s*/, "").replace(/[?!]+$/, "");

  // A piece without its own verb belongs to the piece before it: "close Monday | and Tuesday".
  const clauses: string[] = [];
  for (const piece of t.split(/\s*(?:,|;|\.(?!\d)|\band\b|\bbut\b|\bthen\b|\bplus\b|\bwhile\b)\s*/).filter(Boolean)) {
    // "Bread up 40 cents, milk down 10 cents" is two changes, because each names a product and an amount.
    const own = productsIn(piece, b).length > 0 && /\d/.test(piece) && clauses.length > 0 && /\d/.test(clauses.at(-1)!);
    const follows = /^(?:so |or )?(?:make|bake|prepare|change|set|put) (?:them|it|that|half|twice)\b/.test(piece) && productsIn(clauses.at(-1) ?? "", b).length > 0;
    if (clauses.length && (follows || (!own && !VERB.test(piece)))) clauses[clauses.length - 1] += ` and ${piece}`;
    else clauses.push(piece);
  }
  let changes: Change[] = [];
  let now = b;
  let problem: string | null = null;
  for (const c of clauses) {
    const r = readClause(c, now, original);
    if (typeof r === "string") { problem ??= r; continue; }
    // "Open at 6 and close at 10" is one change to the hours, so the later clause replaces the earlier.
    const days = new Set(r.flatMap((x) => (x.type === "hours" ? x.days : [])));
    changes = changes.flatMap((x): Change[] => (x.type !== "hours" ? [x] : x.days.every((d) => days.has(d)) ? [] : [{ ...x, days: x.days.filter((d) => !days.has(d)) }]));
    changes.push(...r);
    now = applyChanges(b, changes);
  }
  if (!changes.length) return { ok: false, message: problem ?? SCOPE };
  const checked = checkChanges(b, changes);
  return "problem" in checked ? { ok: false, message: checked.problem } : { ok: true, changes: checked.changes };
}
