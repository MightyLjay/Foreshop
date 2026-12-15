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

const NO = {
  who: "Foreshop gives every customer the same price, all week. It cannot test prices for certain days, hours or groups of people yet.",
  when: "Foreshop keeps the same number of staff on every open day. Try “hire one more person” without a day or time.",
  break: "Foreshop cannot test closing in the middle of the day. Try a different opening or closing time instead.",
  costs: "Foreshop cannot test rent, pay or supplier costs as a decision. Change those numbers in your shop, then run a test.",
  short: "Foreshop tests changes that last, on ordinary weeks. It cannot test a holiday or a short offer.",
  either: "That sounds like two options. Test one, then the other, and compare.",
  range: "Pick one amount to test, such as 5% or 10%.",
  nothing: "That keeps the shop as it is, so there is nothing to test.",
  except: "Foreshop could not tell what to leave out. Ask about each product on its own.",
};
const PART_OF_DAY = /\b(mornings?|afternoons?|evenings?|lunch\s?times?|lunch|happy hour|off[- ]peak|peak|rush|between \d|from \d\S*\s*(?:am|pm)?\s*(?:to|until|till|-|–)\s*\d|(?:after|before) \d|after work)\b/;
const SOME_PEOPLE = /\b(students?|seniors?|pensioners?|kids|children|locals|members?|regulars|loyal|tourists?|families|nurses|first[- ]time|new customers|birthdays?)\b/;

/** Finds wording that changes the meaning in a way the simulator cannot honour. Refusing beats testing the wrong thing. */
function cannotTest(t: string): string | null {
  if (/\d\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*(?:%|percent|per cent)/.test(t) && !/\bfrom\b/.test(t)) return NO.range;
  if (/\bor\b(?!\s+(?:so|more|less)\b)/.test(t)) return NO.either;
  if (/\b(?:don't|do not|didn't|never|not)\s+(?:rais|increas|hir|cut|chang|add|touch|do\b)/.test(t)) return NO.nothing;
  if (/\b(?:every other|once a (?:week|month)|(?:first|last) \w+ of the month|just for|for (?:a|an|one|two|three|four|\d+) (?:days?|weeks?|months?)|vacation|christmas|black friday|this week|next week|tomorrow|today only)\b/.test(t)) return NO.short;
  if (/\b(?:rent|wages?|salar(?:y|ies)|minimum wage|electricity|energy|bills?|tax(?:es)?|vat|suppliers?|ingredients?|insurance|loan|interest)\b/.test(t) || /\bcosts?\s+(?:go|goes|going|went|rise|rises|increase|increases|up|down|fall|falls|drop|drops)\b/.test(t) || new RegExp(`\\b(?:pay|paying)\\s+(?:the |my |our |each )*${STAFF}`).test(t) || /\bpay rise\b/.test(t)) return NO.costs;
  if (/\b(?:clos\w*|shut)\b.*\b(?:lunch|siesta|a break|midday)\b/.test(t) || new RegExp(String.raw`\b(?:clos\w*|shut)\s+(?:from|between)\s+${TIME}\s*(?:to|until|till|and|-|–)\s*${TIME}`).test(t)) return NO.break;
  return null;
}

function daysIn(t: string): Weekday[] {
  const range = t.match(/\b(mon|tue|wed|thu|fri|sat|sun)\w*\s*(?:-|–|to|through)\s*(mon|tue|wed|thu|fri|sat|sun)/);
  if (range) {
    const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    const a = names.indexOf(range[1]!), b = names.indexOf(range[2]!);
    return Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => ((a + i) % 7) as Weekday);
  }
  if (/\b(?:7|seven) days(?: a week)?\b/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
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
    return { p, name, key: key.length ? key : name, full: name.every((w) => words.includes(w)) };
  });
  // Words that complete one product's name are used up, so "filter coffee and cake" finds both without adding other coffees.
  const used = new Set(scored.filter((s) => s.full).flatMap((s) => s.name));
  const found = scored.filter((s) => s.full || s.key.some((w) => words.includes(w) && !used.has(w)));
  if (found.length) return found.map((s) => s.p);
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

  // Without named days, "close at 4" leaves a day that already ends at 2 alone, and "open at 6" never opens a day later.
  const latest = Math.max(...open.map((d) => b.open[d]!.to)), earliest = Math.min(...open.map((d) => b.open[d]!.from));
  const each = days.map((d) => {
    const now = b.open[d] ?? typical;
    let next = { ...now };
    if (allDay) next = { from: 0, to: 24 };
    else if (between) next = { from: clockTime(between[1], between[2] ?? (between[4]?.startsWith("a") ? "a" : undefined), "open"), to: clockTime(between[3], between[4], "close") };
    else {
      if (until) { const at = clockTime(until[1], until[2], "close"); next.to = asked.length ? at : at < latest ? Math.min(now.to, at) : Math.max(now.to, at); }
      if (from && !until) { const at = clockTime(from[1], from[2], "open"); next.from = asked.length ? at : at > earliest ? Math.max(now.from, at) : Math.min(now.from, at); }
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
  const less = /\b(fewer|less|fire|firing|lose|losing|let go|lay off|cut|reduc\w*|remov\w*|without|drop|minus|quits?|quitting|resigns?|leaves|leaving|off sick)\b/.test(t);
  if (/\bmyself\b|\balone\b|\bon my own\b|\bsingle\b|\bonly one\b|\bjust one\b|\bjust me\b/.test(t)) return set(1);
  if (/\b(to|with|have|only|just)\s+(only |just )?\S+\s+(?!more|extra|additional|fewer|less)/.test(t) && Number.isFinite(n) && !/\b(more|extra|another|additional|fewer|less|hire|add|fire|lose|let go|remove)\b/.test(t)) return set(n);
  if (new RegExp(`${STAFF}.*\\bto\\s+${NUM}\\b`).test(t)) return set(n);
  if (/\bemploy\w*\b/.test(t) && Number.isFinite(n) && !/\b(more|extra|another|additional)\b/.test(t)) return set(n);
  if (/\bdoubl/.test(t)) return set(now * 2);
  const share = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/);
  if (share) return set(Math.max(1, Math.round(now * (1 + ((less ? -1 : 1) * Number(share[1])) / 100))));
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
  // "From 2.80 to 3.20" is about where the price ends up.
  const move = t.match(/\bfrom\s+[$€£₱¥₹]?\s*\d+(?:\.\d+)?\s+to\s+[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)/);
  if (move) return Number(move[1]);
  const m = t.match(/[$€£₱¥₹]\s*(\d+(?:\.\d+)?)/) ?? t.match(/\b(\d+(?:\.\d+)?)\s*(?:dollars?|euros?|pounds?|pesos?|bucks)/);
  if (m) return Number(m[1]);
  const c = t.match(/\b(\d+)\s*(?:cents?|c|p|pence)\b/);
  if (c) return Number(c[1]) / 100;
  return /\b(?:a|one) (?:dollar|euro|pound|buck)\b/.test(t) ? 1 : NaN;
};

/** How the previous piece was meant, so "coffee by 10% and tea by 5%" goes the same way twice. */
type Manner = { sign: 1 | -1; exact: boolean };

function priceChange(t: string, b: Business, last: Manner | null): { changes: Change[]; manner: Manner } | string {
  if (daysIn(t).length || PART_OF_DAY.test(t) || SOME_PEOPLE.test(t) || new RegExp(`\\b(?:give|for|to)\\s+(?:the |my |our |all )*${STAFF}\\b`).test(t)) return NO.who;
  const found = productsIn(t, b);
  const pct = percentIn(t), amount = amountIn(t);
  const onto = /\badd\w*\b.*\d.*\b(?:to|on)\b/.test(t);
  const down = (DOWN.test(t) || /(?:^|\s)[-–]\s*\d/.test(t)) && !/\bcharge more|\bmore expensive/.test(t);
  const up = UP.test(t) || onto || /\+\s*\d|\b(?:rise|extra)\b/.test(t) || (/\bmore\b/.test(t) && !down);
  const told = up || down;
  const sign: 1 | -1 = !told && last ? last.sign : down && !/\brais|increas|put up\b/.test(t) ? -1 : 1;
  // Some but not all of the things in a group were recognised: "cut food" must not become "cut everything".
  if (!found.length && /\b(?:food|meals|snacks|sweets|desserts)\b/.test(t)) return "Which products do you mean? Name them as they appear on the price board.";

  if (Number.isFinite(pct)) {
    if (!told && !last && pct > 0 && !/\bdoubl|tripl/.test(t)) return `Should ${found[0] ? `the price of ${found[0].name.toLowerCase()}` : "prices"} go up or down by ${pct}%?`;
    const percent = pct < 0 ? pct : sign * pct;
    return { changes: found.length ? found.map((p) => ({ type: "price", product: p.id, percent })) : [{ type: "price", product: "all", percent }], manner: { sign, exact: false } };
  }
  if (Number.isFinite(amount)) {
    const list = found.length ? found : b.products;
    const by = /\bby\s*[$€£₱¥₹]?\s*(?:\d|a\b|one\b|half\b)/.test(t);
    const aimed = /\b(to|for|at|charge)\s*(?:only |just )?[$€£₱¥₹]?\s*\d/.test(t) && !onto && !/\d\s*(?:\w+\s+)?(more|less|off|extra)\b/.test(t) && !/\bmore for\b/.test(t) && !/\b(up|down)\b(?!.*\bto\b)/.test(t);
    // With no word for up or down, an amount is simply the new price.
    const exact = !by && (aimed || (!told && (last?.exact ?? true)));
    if (exact && !found.length) return "Which product should that price apply to? Name it as it appears on the price board.";
    return { changes: list.map((p) => ({ type: "priceTo", product: p.id, price: Math.round(Math.max(0.05, exact ? amount : p.price + sign * amount) * 100) / 100 })), manner: { sign, exact } };
  }
  const bare = t.match(/\b(?:to|them|it|at)\s+(\d+(?:\.\d+)?)\b/);
  if (bare && found.length) return { changes: found.map((p) => ({ type: "priceTo", product: p.id, price: Number(bare[1]) })), manner: { sign, exact: true } };
  if (up || down) return "By how much? For example “by 10%” or “by 50 cents”.";
  return { changes: [], manner: { sign, exact: false } };
}

function stockChange(t: string, b: Business): Change[] {
  const found = productsIn(t, b).filter((p) => p.dailyStock !== null);
  const less = /\b(less|fewer|cut|reduc\w*|halv\w*)\b/.test(t) && !/again/.test(t);
  const pct = percentIn(t);
  const units = num(t.match(new RegExp(`\\b(${NUM})\\s+(?:more|extra|additional|fewer|less)\\b`))?.[1]);
  const list = found.length ? found.map((p) => p.id) : ["all"];
  if (Number.isFinite(pct)) return list.map((product) => ({ type: "stock", product, percent: pct < 0 ? pct : less ? -pct : pct }));
  const target = num(t.match(new RegExp(`\\b(?:bake|make|prepare|stock|order|produce)\\s+(?:only |just )?(\\d+)\\s+(?!more|extra|additional|fewer|less|%|percent)`))?.[1]);
  if (Number.isFinite(target) && found.length === 1) return [{ type: "stock", product: found[0]!.id, percent: Math.max(-90, Math.min(300, Math.round((target / Math.max(1, found[0]!.dailyStock ?? 1) - 1) * 100))) }];
  if (Number.isFinite(units) && found.length) return found.map((p) => ({ type: "stock", product: p.id, percent: Math.round(((less ? -units : units) / Math.max(1, p.dailyStock ?? 1)) * 100) }));
  return list.map((product) => ({ type: "stock", product, percent: less ? -25 : 25 }));
}

function addProduct(t: string, b: Business, original: string): Change[] | string {
  const m = t.match(/\b(?:add|sell|offer|introduce|launch|start selling|serve|start serving|start offering)\s+(?:a |an |some |the |new |our own )*(.+?)(?:\s+(?:for|at|priced at|costing)\s+[$€£₱¥₹]?\s*(\d+(?:\.\d+)?).*|\s+to the menu.*|$)/);
  const menu = t.match(/\bput\s+(?:a|an|some)?\s*[$€£₱¥₹]\s*(\d+(?:\.\d+)?)\s+(.+?)\s+on (?:the|our) menu/) ?? t.match(/\b(?:add|sell|offer|introduce|launch)\s+(?:a |an |some )?[$€£₱¥₹]\s*(\d+(?:\.\d+)?)\s+(?!to\b|on\b)(.+)$/);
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

/** True when the words name something already on the price board, so "sell coffee for $4" is a new price and "add iced coffee" is not. */
function alreadySold(name: string, b: Business): boolean {
  const words = name.split(/[^a-z0-9à-ÿ]+/).filter((w) => w && !/^(by|the|a|an|of|some|our|my|your|per|each|all|every|everything|it|them|that|those)$/.test(w)).map(stem);
  return words.length === 0 || b.products.some((p) => { const own = p.name.toLowerCase().split(/[^a-z0-9à-ÿ]+/).map(stem); return words.every((w) => own.includes(w)); });
}

/** "Open only at weekends" means closing on every other day. */
function onlyOn(t: string, b: Business): Change[] | null {
  if (!/\b(?:open(?:ing)?|trade|trading|work)\s+(?:only|just)\b|\b(?:only|just)\s+(?:be\s+)?(?:open|opening|trade|work)\b/.test(t) || !daysIn(t).length) return null;
  const keep = daysIn(t), shut = b.open.flatMap((h, d) => (h && !keep.includes(d as Weekday) ? [d as Weekday] : []));
  return [...hoursChange(t, b), ...(shut.length ? [{ type: "close" as const, days: shut }] : [])];
}

function readClause(t: string, b: Business, original: string, last: Manner | null): Change[] | string | { changes: Change[]; manner: Manner } {
  const staffWord = new RegExp(`\\b${STAFF}\\b`).test(t) || /\b(myself|alone|on my own|just me)\b/.test(t);
  const priceWord = /\b(pric\w*|charge|cost|expensive|cheap|cheaper|discount\w*)\b|%\s*off|\boff\b/.test(t);
  const hoursWord = /\b(open\w*|clos\w*|shut|hours?|until|till|stay|earlier|later|early|start(ing)? at)\b/.test(t) || (daysIn(t).length > 0 && /\d\s*(am|pm)?\s*(to|-|–)\s*\d/.test(t)) || /24\/7/.test(t);
  const found = productsIn(t, b);

  if (/\b(stop selling|stop stocking|stop serving|stop making|stop offering|get rid of|discontinu\w*|no longer sell|remove|take\b.*\boff the menu|drop)\b/.test(t) && found.length && (!priceWord || /off the menu/.test(t)) && !Number.isFinite(percentIn(t)) && !Number.isFinite(amountIn(t))) {
    return found.map((p) => ({ type: "removeProduct", product: p.id }));
  }
  const swap = t.match(/\b(?:replace|swap)\s+(.+?)\s+(?:with|for)\s+(.+)$/);
  if (swap) {
    const out = productsIn(swap[1]!, b), into = addProduct(`sell ${swap[2]}`, b, original);
    if (typeof into === "string") return into;
    return out.length === 1 && into.length && !alreadySold(swap[2]!.replace(/\s+(?:for|at)\s+.*$/, ""), b) ? [{ type: "removeProduct", product: out[0]!.id }, ...into] : [];
  }
  const only = onlyOn(t, b);
  if (only) return only;
  if (staffWord && !priceWord && !Number.isFinite(amountIn(t)) && !(/\d\s*(?:%|percent)/.test(t) && found.length)) {
    if (daysIn(t).length || PART_OF_DAY.test(t)) return NO.when;
    const s = staffChange(t, b);
    if (s.length) return s;
  }
  if (/\b(clos\w*|shut|not open|don'?t open|stop opening|day off|skip)\b/.test(t) && daysIn(t).length && !/\b(at|until|till|by|earlier|later|early|hours?)\b/.test(t)) {
    const days = daysIn(t).filter((d) => b.open[d]);
    return days.length ? [{ type: "close", days }] : "The shop is already closed then.";
  }
  if (hoursWord && !priceWord) {
    const h = hoursChange(t, b);
    if (h.length) return h;
    if (/\b(late|later|early|earlier|longer|shorter|fewer|reduc\w*|extend\w*)\b/.test(t) && /\b(open\w*|clos\w*|stay|hours?)\b/.test(t)) return "Until what time? For example “stay open until 8 pm on Fridays”.";
  }
  if (!priceWord && found.some((p) => p.dailyStock !== null) && /\b(bak\w*|prepar\w*|mak\w*|stock\w*|order\w*|produc\w*|doubl\w*|halv\w*|more|fewer|less|extra|running out|run out)\b/.test(t) && !Number.isFinite(amountIn(t))) return stockChange(t, b);
  if (!priceWord && /\b(bak\w*|prepar\w*|stock\w*)\b/.test(t) && /\b(more|less|fewer|%|everything)/.test(t)) return stockChange(t, b);
  const offered = t.match(/\b(?:add|sell|offer|introduce|launch|start selling|serve|start serving)\s+(.+?)\s+(?:for|at|priced at)\s+[$€£₱¥₹]?\s*\d/)?.[1];
  const brandNew = offered !== undefined && !Number.isFinite(percentIn(t)) && !/\d/.test(offered) && !alreadySold(offered, b);
  if ((!found.length || brandNew) && !(offered && alreadySold(offered, b)) && /\b(add|sell|offer|introduc\w*|launch|serve|serving|on the menu)\b/.test(t) && !/\bprices?\b/.test(t) && !Number.isFinite(percentIn(t))) { const a = addProduct(t, b, original); if (typeof a === "string" || a.length) return a; }
  // "Raise the flat white to 4.50 and the tea to 3" never says the word price.
  const bare = found.length > 0 && /\b(?:to|at|them|it)\s+\d/.test(t) && (last?.exact || /\b(rais\w*|lower\w*|cut|drop|increas\w*|reduc\w*|put|set|make|chang\w*|mov\w*|bump)\b/.test(t));
  if (priceWord || bare || Number.isFinite(percentIn(t)) || (found.length && Number.isFinite(amountIn(t)))) return priceChange(t, b, last);
  return [];
}

export function parseQuestion(text: string, b: Business): Reading {
  const original = text.trim().replace(/\s+/g, " ");
  if (original.length < 3) return { ok: false, message: "Type the change you are thinking about, such as “raise all prices by 10%”." };
  const t = original.toLowerCase().replace(/[’‘]/g, "'").replace(/^(what if|what happens if|what would happen if|should|could|can|how about|suppose|imagine|if)\s+(i|we|you)?\s*/, "").replace(/[?!]+$/, "")
    // "₱2,500" is one number, and "without raising prices" changes nothing.
    .replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/,?\s*\b(?:without|instead of)\s+(?:\w+ing\b[^,;]*|[$€£₱¥₹]?\d\S*(?:\s*(?:am|pm))?)/g, "");
  const refuse = cannotTest(t);
  if (refuse) return { ok: false, message: refuse };

  // "Everything except tea": read the first half, then spell out every product it still covers.
  const but = t.match(/^(.*?)\s*\b(?:except(?: for)?|apart from|excluding|other than|but not|not including)\b\s*(.*)$/);
  if (but) {
    // "Everything except coffee goes up 5%" puts the change after the exception.
    const after = but[2]!.match(/^(.*?)\s+((?:goes?|going|up|down|by|should)\b.*)$/);
    const first = parseQuestion(but[1]!, b), main = first.ok || !after ? first : parseQuestion(`${but[1]} ${after[2]}`, b);
    const left = productsIn(first.ok || !after ? but[2]! : after[1]!, b).map((p) => p.id);
    if (!main.ok) return main;
    if (!left.length || !main.changes.every((c) => (c.type === "price" || c.type === "stock") && c.product === "all")) return { ok: false, message: NO.except };
    return { ok: true, changes: main.changes.flatMap((c) => b.products.filter((p) => !left.includes(p.id) && (c.type !== "stock" || p.dailyStock !== null)).map((p) => ({ ...c, product: p.id }) as Change)) };
  }

  // A piece without its own verb belongs to the piece before it: "close Monday | and Tuesday".
  const clauses: string[] = [];
  for (const piece of t.split(/\s*(?:,|;|\.(?!\d)|\band\b|\bbut\b|\bthen\b|\bplus\b|\bwhile\b)\s*/).filter(Boolean)) {
    // "Bread up 40 cents, milk down 10 cents" is two changes, because each names a product and an amount.
    const own = productsIn(piece, b).length > 0 && /\d/.test(piece) && clauses.length > 0 && /\d/.test(clauses.at(-1)!);
    const follows = /^(?:so |or )?(?:make|bake|prepare|change|set|put) (?:them|it|that|half|twice)\b/.test(piece) && productsIn(clauses.at(-1) ?? "", b).length > 0;
    // "Open at 6 on weekdays and 8 on Saturdays" is two sets of hours. The second borrows its verb from the first.
    const before = clauses.at(-1) ?? "";
    if (daysIn(piece).length && /^(?:at |from |until |till )?\d/.test(piece) && !/[%$€£₱¥₹]/.test(piece) && daysIn(before).length && /\d/.test(before) && (/\b(open\w*|clos\w*|until|till|stay)\b/.test(before) || /\d\s*(?:am|pm)?\s*(?:to|-|–)\s*\d/.test(before))) {
      const time = piece.replace(/^(?:at|from|until|till)\s+/, "");
      clauses.push(/\d\S*\s*(?:am|pm)?\s*(?:to|until|till|-|–)\s*\d/.test(time) ? `open from ${time}` : `${/\b(clos\w*|until|till|stay)\b/.test(before) ? "close at" : "open at"} ${time}`);
      continue;
    }
    const hours = /\d\S*\s*(?:am|pm)?\s*(?:to|until|till|-|–)\s*\d/;
    if (daysIn(piece).length && daysIn(before).length && hours.test(piece) && hours.test(before)) { clauses.push(piece); continue; }
    if (clauses.length && (follows || (!own && !VERB.test(piece)))) clauses[clauses.length - 1] += ` and ${piece}`;
    else clauses.push(piece);
  }
  let changes: Change[] = [];
  let now = b;
  let last: Manner | null = null;
  let about: Product[] = [];
  for (let c of clauses) {
    // "Bake fewer croissants and sell them for $3.80": "them" is what the previous piece was about.
    if (/\b(?:them|it|those)\b/.test(c) && !productsIn(c, now).length && about.length === 1) c = c.replace(/\b(?:them|it|those)\b/, about[0]!.name.toLowerCase());
    about = productsIn(c, now);
    const read = readClause(c, now, original, last);
    // Testing only half of what was asked would answer a different question, so one unclear part stops it all.
    if (typeof read === "string") return { ok: false, message: read };
    const r = Array.isArray(read) ? read : read.changes;
    if (!r.length && clauses.length > 1 && !about.length && /^(?:also |to |i |we )*(?:add|start|run|launch|offer|buy|give|get|advertise|move|paint|renovate|introduce|build|rent)\b/.test(c)) return { ok: false, message: `Foreshop cannot test “${c}”. Leave that part out and ask again.` };
    last = Array.isArray(read) ? null : read.manner;
    // "Open at 6 and close at 10" is one change to the hours, so the later clause replaces the earlier.
    const days = new Set(r.flatMap((x) => (x.type === "hours" ? x.days : [])));
    changes = changes.flatMap((x): Change[] => (x.type !== "hours" ? [x] : x.days.every((d) => days.has(d)) ? [] : [{ ...x, days: x.days.filter((d) => !days.has(d)) }]));
    changes.push(...r);
    now = applyChanges(b, changes);
  }
  if (!changes.length) return { ok: false, message: SCOPE };
  const checked = checkChanges(b, changes);
  return "problem" in checked ? { ok: false, message: checked.problem } : { ok: true, changes: checked.changes };
}
