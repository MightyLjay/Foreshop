import type { Business, Product, Weekday } from "@/engine";

/** The words owners use for numbers, times, products and people. Shared by everything that reads a question. */
const NUMBER: Record<string, number> = {
  a: 1,
  an: 1,
  another: 1,
  single: 1,
  one: 1,
  two: 2,
  couple: 2,
  both: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};
export const NUM = String.raw`(?:\d+(?:\.\d+)?|${Object.keys(NUMBER)
  .sort((a, b) => b.length - a.length)
  .join("|")})`;
export const num = (s: string | undefined) => (s === undefined ? NaN : (NUMBER[s] ?? Number(s)));

export const UP =
  /\b(rais\w*|increas\w*|put up|bump\w*|hik\w*|higher|more expensive|dearer|pricier|charge more|up|lift\w*)\b/;
export const DOWN =
  /\b(cut\w*|lower\w*|reduc\w*|drop\w*|decreas\w*|discount\w*|cheaper|less expensive|charge less|down|slash\w*|off|sale)\b/;
export const STAFF = String.raw`(?:staff|employees?|workers?|people|persons?|baristas?|cashiers?|stylists?|servers?|waiters?|hairdressers?|assistants?|helpers?|hands?|pair of hands|clerks?|cooks?|bakers?|barbers?|team members?)`;
export const PART_OF_DAY =
  /\b(mornings?|afternoons?|evenings?|lunch\s?times?|lunch|happy hour|off[- ]peak|peak|rush|between \d|from \d\S*\s*(?:am|pm)?\s*(?:to|until|till|-|–)\s*\d|(?:after|before) \d+(?:[:.]\d+)?\s*(?:am|pm)?|after work)\b/;

const DAY: [RegExp, Weekday[]][] = [
  [/\bsun(day)?s?\b/, [0]],
  [/\bmon(day)?s?\b/, [1]],
  [/\btue(s|sday)?s?\b/, [2]],
  [/\bwed(nesday)?s?\b/, [3]],
  [/\bthu(r|rs|rsday)?s?\b/, [4]],
  [/\bfri(day)?s?\b/, [5]],
  [/\bsat(urday)?s?\b/, [6]],
  [/\bweekends?\b/, [6, 0]],
  [/\bweekdays?\b/, [1, 2, 3, 4, 5]],
];

export function daysIn(t: string): Weekday[] {
  const range = t.match(/\b(mon|tue|wed|thu|fri|sat|sun)\w*\s*(?:-|–|to|through)\s*(mon|tue|wed|thu|fri|sat|sun)/);
  if (range) {
    const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    const a = names.indexOf(range[1]!),
      b = names.indexOf(range[2]!);
    return Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => ((a + i) % 7) as Weekday);
  }
  if (/\b(?:7|seven) days(?: a week)?\b/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  return [...new Set(DAY.flatMap(([r, d]) => (r.test(t) ? d : [])))];
}

export const stem = (w: string) =>
  w
    .replace(/(?<=..)(ies)$/, "y")
    .replace(/(?<=[^s]{2})(?:es|s)$/, "")
    .replace(/(?<=..)e$/, "");
/** Words too common to identify a product on their own. */
const COMMON = new Set(["and", "the", "fresh", "ready", "all", "hot", "cold", "day", "our", "price", "slice", "loaf"]);

const COFFEE = /coffee|\b(?:flat white|latte|cappuccino|espresso|americano|mocha|cold brew|macchiato|cortado)s?\b/i;

export function productsIn(t: string, b: Business): Product[] {
  const words = t
    .split(/[^a-z0-9à-ÿ]+/)
    .filter(Boolean)
    .map(stem);
  const scored = b.products.map((p) => {
    const name = p.name
      .toLowerCase()
      .split(/[^a-z0-9à-ÿ]+/)
      .filter(Boolean)
      .map(stem);
    const key = name.filter((w) => !COMMON.has(w));
    return { p, name, key: key.length ? key : name, full: name.every((w) => words.includes(w)) };
  });
  // Words that complete one product's name are used up, so "filter coffee and cake" finds both without adding other coffees.
  const used = new Set(scored.filter((s) => s.full).flatMap((s) => s.name));
  const found = scored.filter((s) => s.full || s.key.some((w) => words.includes(w) && !used.has(w)));
  // "Coffee prices" means every coffee, also the ones whose name never says so.
  if (
    /\bcoffees?\b(?! (?:machine|beans?|shops?|chains?))/.test(t) &&
    !found.some((s) => s.full && s.name.includes("coffe"))
  ) {
    const coffees = b.products.filter((p) => COFFEE.test(p.name));
    if (coffees.length) return b.products.filter((p) => coffees.includes(p) || found.some((s) => s.p === p));
  }
  if (found.length) return found.map((s) => s.p);
  if (/\bdrinks?\b|\bespresso\b/.test(t))
    return b.products.filter((p) => COFFEE.test(p.name) || /\btea|drink|juice/i.test(p.name));
  if (/\bpastr|\bbak(ed|ery)\b/.test(t))
    return b.products.filter((p) => /croissant|cake|muffin|pastr|bun|loaf|bread|scone|cookie/i.test(p.name));
  return [];
}

export function clockTime(raw: string | undefined, half: string | undefined, role: "open" | "close"): number {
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
export const TIME = String.raw`(midnight|noon|\d{1,2}(?:[:.]\d{2})?|${Object.keys(NUMBER).slice(3).join("|")})\s*(a\.?m\.?|p\.?m\.?)?`;

export const percentIn = (t: string) => {
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pct)/);
  if (m) return Number(m[1]);
  const w = t.match(new RegExp(`\\b(${NUM})\\s+(?:percent|per cent)`));
  if (w) return num(w[1]);
  if (/\bhalf as (many|much)( again)?\b/.test(t)) return /again|more/.test(t) ? 50 : -50;
  const part = t.match(/\b(?:a|one)\s+(third|quarter|fifth|tenth)\b/);
  if (part) return { third: 33, quarter: 25, fifth: 20, tenth: 10 }[part[1]!]!;
  return /\bdoubl/.test(t) ? 100 : /\btripl/.test(t) ? 200 : /\bhalf|halv|halve/.test(t) ? -50 : NaN;
};
export const amountIn = (t: string) => {
  // "From 2.80 to 3.20" is about where the price ends up.
  const move = t.match(/\bfrom\s+[$€£₱¥₹]?\s*\d+(?:\.\d+)?\s+to\s+[$€£₱¥₹]?\s*(\d+(?:\.\d+)?)/);
  if (move) return Number(move[1]);
  const m =
    t.match(/[$€£₱¥₹]\s*(\d+(?:\.\d+)?)/) ?? t.match(/\b(\d+(?:\.\d+)?)\s*(?:dollars?|euros?|pounds?|pesos?|bucks)/);
  if (m) return Number(m[1]);
  const c = t.match(/\b(\d+)\s*(?:cents?|c|p|pence)\b/);
  if (c) return Number(c[1]) / 100;
  return /\b(?:a|one) (?:dollar|euro|pound|buck)\b/.test(t) ? 1 : NaN;
};

/** A number typed without a currency sign, as most people do on a phone: "16 an hour", "80 a week". */
export const bareAmount = (t: string) => {
  const signed = amountIn(t);
  if (Number.isFinite(signed)) return signed;
  const m = t.match(
    new RegExp(
      String.raw`(?<![\d.:])\b(\d+(?:\.\d+)?)\b(?!\s*(?:%|percent|per cent|am\b|pm\b|:|(?:more |extra |new |fewer )?(?:${STAFF}|seats?|tables?|hours?|days?|weeks?|months?|times?)\b))`,
    ),
  );
  return m ? Number(m[1]) : NaN;
};

const PARTS: [RegExp, from: number, to: number][] = [
  [/\b(?:mornings?|before work)\b/, 0, 11],
  [/\blunch\s?(?:time|hour)?s?\b/, 12, 14],
  [/\bafternoons?\b/, 13, 17],
  [/\b(?:evenings?|after work)\b/, 17, 24],
];
/** A part of the day, such as "3 to 5" or "after 4 pm". Reads bare hours as the ones the shop is open. */
export function timesIn(t: string, b: Business): { from: number; to: number } | null {
  const open = b.open.filter((h) => h !== null);
  const first = Math.min(...open.map((h) => h.from)),
    last = Math.max(...open.map((h) => h.to));
  const hour = (raw: string | undefined, half: string | undefined) => {
    const h = clockTime(raw, half ?? "a", "open");
    return half || h >= 12 ? [h] : [h, h + 12];
  };
  const both = t.match(
    new RegExp(String.raw`\b${TIME}\s*(?:to|until|till|and|-|–)\s*${TIME}(?!\s*(?:%|percent|\w*\s*(?:off|for)\b))`),
  );
  if (both) {
    // "3 to 5" could be four different stretches. The one inside opening hours is meant, and the shortest if there are several.
    const pairs = hour(both[1], both[2])
      .flatMap((from) => hour(both[3], both[4]).map((to) => ({ from, to })))
      .filter((x) => x.to > x.from);
    const inside = pairs.filter((x) => x.from >= first - 1 && x.to <= last + 1);
    return (inside.length ? inside : pairs).sort((x, y) => x.to - x.from - (y.to - y.from))[0] ?? null;
  }
  const edge = t.match(new RegExp(String.raw`\b(after|from|before|until|till)\s+${TIME}(?!\s*%)`));
  if (edge) {
    const at = hour(edge[2], edge[3]).find((h) => h > first && h < last);
    if (at === undefined) return null;
    return /after|from/.test(edge[1]!) ? { from: at, to: last } : { from: first, to: at };
  }
  const part = PARTS.find(([r]) => r.test(t));
  if (!part) return null;
  const from = Math.max(first, part[1]),
    to = Math.min(last, part[2]);
  return to > from ? { from, to } : null;
}

/** "Rent goes up 500" does not say how often it is paid, and a share of it needs no period. */
export const saysHowOften = (t: string) =>
  /%|percent|\b(?:a|per|each|every)\s+(?:day|week|month|year)\b|\b(?:daily|weekly|monthly|yearly|annual)/.test(t);

/** Letters to add, remove, change or swap to turn one word into the other. */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
}
