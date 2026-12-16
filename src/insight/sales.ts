import { customersPerDay, fitBusiness, fitDemand, WEEKDAYS, type Sale } from "@/engine";
import { CURRENCIES, sizeToSales, type Draft } from "./draft";
import { KINDS } from "./kinds";
import { readNumber } from "./number";

export type Cell = string | number | boolean | Date | null | undefined;
export type Table = Cell[][];
/** What a column can mean. */
export const ROLES = ["date", "time", "product", "price", "total", "quantity", "ticket"] as const;
export type Role = (typeof ROLES)[number];
export type Columns = Partial<Record<Role, number>>;

/** Splits a text file into rows. Handles quotes, and commas, semicolons, tabs or bars between values. */
export function parseCsv(text: string): Table {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.slice(0, clean.search(/\r?\n/) === -1 ? undefined : clean.search(/\r?\n/));
  const split = [",", ";", "\t", "|"].map((c) => ({ c, n: firstLine.split(c).length })).sort((a, b) => b.n - a.n)[0]!.c;
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === split) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) => {
  const year = y < 100 ? 2000 + y : y;
  const t = new Date(Date.UTC(year, m - 1, d));
  return year > 1990 && year < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
    ? t.toISOString().slice(0, 10)
    : null;
};

export function readDate(v: Cell, dayFirst: boolean): string | null {
  if (v instanceof Date) return Number.isNaN(+v) ? null : v.toISOString().slice(0, 10);
  // Spreadsheets count days from 1900.
  if (typeof v === "number")
    return v > 20_000 && v < 80_000 ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})(?!\d)/);
  if (m) return dayFirst ? iso(+m[3]!, +m[2]!, +m[1]!) : iso(+m[3]!, +m[1]!, +m[2]!);
  m = s.match(/^(?:[a-z]{3,9},?\s+)?(\d{1,2})[ -]([a-z]{3})[a-z]*\.?,?[ -](\d{2,4})/i);
  if (m) return iso(+m[3]!, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!);
  m = s.match(/^(?:[a-z]{3,9},?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i);
  if (m) return iso(+m[3]!, MONTHS.indexOf(m[1]!.toLowerCase()) + 1, +m[2]!);
  return null;
}

export function readHour(v: Cell): number | null {
  if (v instanceof Date) {
    const h = v.getUTCHours();
    return h === 0 && v.getUTCMinutes() === 0 && v.getUTCSeconds() === 0 ? null : h;
  }
  if (typeof v === "number") {
    if (v > 0 && v < 1) return Math.floor(v * 24 + 1e-6);
    if (Number.isInteger(v) && v >= 0 && v <= 23) return v;
    const part = v % 1;
    return v > 20_000 && part > 0 ? Math.floor(part * 24 + 1e-6) : null;
  }
  if (typeof v !== "string") return null;
  const m =
    v.match(/(?:^|[T\s])(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap])?\.?m?/i) ??
    v.trim().match(/^(\d{1,2})()\s*([ap])m$/i);
  if (!m) return /^\d{1,2}$/.test(v.trim()) && +v <= 23 ? +v : null;
  let h = +m[1]!;
  const half = m[3]?.toLowerCase();
  if (half === "p" && h < 12) h += 12;
  if (half === "a" && h === 12) h = 0;
  return h <= 23 ? h : null;
}

const NAMES: Record<Role, RegExp> = {
  date: /^(date|day|datum|fecha|petsa|sold ?(on|at)|created( at)?|order ?date|sale ?date|transaction ?date|date ?time|datetime|timestamp)/i,
  time: /^(time|hour|order ?time|sale ?time|transaction ?time)/i,
  product: /(product|item|description|article|menu|service|coffee_?name|^name$|^sku name)/i,
  price: /(unit ?price|^price|item ?price|price ?each|^rate$)/i,
  total: /(total|amount|gross|net ?sales|^sales$|money|revenue|paid|value)/i,
  quantity: /(qty|quantity|units|count|pieces|number sold)/i,
  ticket: /(transaction|ticket|receipt|order|invoice|bill|check)[ _-]?(id|no|num|number|#)?$/i,
};
const plain = (c: Cell) =>
  String(c ?? "")
    .trim()
    .replace(/[_]+/g, " ");

/** Finds the row of headings. Exports often start with a title and a few empty lines. */
export function headerRow(t: Table): number {
  let best = 0,
    score = 0;
  t.slice(0, 15).forEach((row, i) => {
    const n = ROLES.filter((r) => row.some((c) => typeof c === "string" && NAMES[r].test(plain(c)))).length;
    if (n > score) {
      score = n;
      best = i;
    }
  });
  return best;
}

/** Guesses what each column means, from its heading first and its contents second. */
export function guessColumns(t: Table, head = headerRow(t)): Columns {
  const header = (t[head] ?? []).map(plain);
  const body = t.slice(head + 1, head + 200);
  const share = (c: number, ok: (v: Cell) => boolean) => {
    const xs = body.map((r) => r[c]).filter((v) => v !== null && v !== undefined && v !== "");
    return xs.length ? xs.filter(ok).length / xs.length : 0;
  };
  const isDate = (v: Cell) => readDate(v, true) !== null || readDate(v, false) !== null;
  const fits: Record<Role, (c: number) => boolean> = {
    date: (c) => share(c, isDate) > 0.8,
    time: (c) => share(c, (v) => readHour(v) !== null) > 0.8,
    product: (c) => share(c, (v) => typeof v === "string" && /\p{L}/u.test(v)) > 0.7,
    price: (c) => share(c, (v) => readNumber(v) !== null && !isDate(v)) > 0.8,
    total: (c) => share(c, (v) => readNumber(v) !== null && !isDate(v)) > 0.8,
    quantity: (c) => share(c, (v) => readNumber(v) !== null && !isDate(v)) > 0.8,
    ticket: (c) => share(c, () => true) > 0,
  };
  const out: Columns = {};
  const taken = new Set<number>();
  for (const role of ["date", "time", "price", "total", "quantity", "product", "ticket"] as const) {
    const c = header.findIndex((h, i) => !taken.has(i) && NAMES[role].test(h) && fits[role](i));
    if (c >= 0) {
      out[role] = c;
      taken.add(c);
    }
  }
  for (const role of ["date", "product"] as const)
    if (out[role] === undefined) {
      const c = header.findIndex((_, i) => !taken.has(i) && fits[role](i));
      if (c >= 0) {
        out[role] = c;
        taken.add(c);
      }
    }
  return out;
}

export interface Reading {
  sales: Sale[];
  skipped: number;
  days: number;
  from: string;
  to: string;
  hasTime: boolean;
  hasPrice: boolean;
  hasTicket: boolean;
  /** Each row is a whole day of one product, so the number of customers is unknown. */ totals: boolean;
  /** Found beside the prices, when the file shows one. */ currency?: string;
}
const MAX_COPIES = 60,
  MAX_ITEMS = 600_000;

/** Turns rows into sales. Returns a plain message when the file cannot be used. */
export function readSales(t: Table, columns: Columns, head = headerRow(t)): Reading | { problem: string } {
  const { date, product } = columns;
  if (date === undefined) return { problem: "Choose the column that holds the date of each sale." };
  if (product === undefined) return { problem: "Choose the column that holds the product names." };
  const body = t.slice(head + 1);

  // "03/04/2025" can mean March or April. The wrong reading scatters the dates, so take the tighter one.
  const span = (dayFirst: boolean) => {
    const xs = body
      .map((r) => readDate(r[date], dayFirst))
      .filter((d) => d !== null)
      .sort();
    return { read: xs.length, days: xs.length ? (Date.parse(xs.at(-1)!) - Date.parse(xs[0]!)) / 864e5 : 0 };
  };
  const a = span(true),
    b = span(false);
  const dayFirst = a.read !== b.read ? a.read > b.read : a.days < b.days;

  // One row per product per day with large quantities is a daily summary, not a list of receipts.
  const perDay = new Map<string, number>();
  let many = 0,
    rows = 0;
  if (columns.quantity !== undefined && columns.ticket === undefined)
    for (const r of body) {
      const d = readDate(r[date], dayFirst),
        q = readNumber(r[columns.quantity]);
      if (!d || q === null || q <= 0) continue;
      const key = `${d}|${plain(r[product]).toLowerCase()}`;
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
      rows++;
      if (q >= 4) many++;
    }
  const totals =
    rows > 0 &&
    perDay.size / rows > 0.95 &&
    many / rows > 0.5 &&
    body.every((r) => columns.time === undefined || readHour(r[columns.time]) === null);

  const names = new Map<string, string>();
  const sales: Sale[] = [];
  let skipped = 0,
    timed = 0,
    priced = 0;
  for (const r of body) {
    const d = readDate(r[date], dayFirst);
    const name = plain(r[product]);
    const qty = columns.quantity === undefined ? 1 : readNumber(r[columns.quantity]);
    const unit = columns.price === undefined ? null : readNumber(r[columns.price]);
    const total = columns.total === undefined ? null : readNumber(r[columns.total]);
    // Refunds and summary lines are not sales.
    if (
      !d ||
      !name ||
      /^(grand )?(sub)?total\b/i.test(name) ||
      qty === null ||
      qty <= 0 ||
      (unit ?? 0) < 0 ||
      (total ?? 0) < 0
    ) {
      skipped++;
      continue;
    }
    const hour = (columns.time === undefined ? null : readHour(r[columns.time])) ?? readHour(r[date]);
    const price = unit ?? (total === null ? null : total / qty);
    if (hour !== null) timed++;
    if (price !== null && price > 0) priced++;
    const key = name.toLowerCase();
    if (!names.has(key)) names.set(key, name.slice(0, 40));
    const ticket = columns.ticket === undefined ? undefined : plain(r[columns.ticket]);
    const sale: Sale = {
      date: d,
      hour: hour ?? 12,
      product: names.get(key)!,
      price: Math.round((price ?? 0) * 100) / 100,
      ...(ticket ? { ticket: `${d} ${ticket}` } : {}),
    };
    if (totals) {
      if (sales.length + qty > MAX_ITEMS)
        return {
          problem:
            "That file holds more sales than Foreshop can read. Export a shorter period, such as the last six months.",
        };
      for (let i = 0; i < Math.round(qty); i++) sales.push(sale);
      continue;
    }
    for (let i = 0; i < Math.min(MAX_COPIES, Math.max(1, Math.round(qty))); i++)
      sales.push(i && !ticket ? { ...sale, ticket: `${d} row ${sales.length - i}` } : sale);
    // Several of one item on one line were bought by one customer.
    if (!ticket && qty > 1.5) {
      const n = Math.min(MAX_COPIES, Math.round(qty)),
        id = `${d} line ${sales.length}`;
      for (let i = 1; i <= n; i++) sales[sales.length - i] = { ...sale, ticket: id };
    }
  }
  if (sales.length < 20)
    return { problem: "Fewer than 20 sales could be read. Check that the right columns are chosen." };
  sales.sort((x, y) => x.date.localeCompare(y.date) || x.hour - y.hour);
  const days = new Set(sales.map((s) => s.date)).size;
  const money = columns.price ?? columns.total;
  const currency =
    money === undefined
      ? undefined
      : Object.keys(CURRENCIES).find((c) => body.slice(0, 50).some((r) => String(r[money] ?? "").includes(c)));
  return {
    sales,
    skipped,
    days,
    from: sales[0]!.date,
    to: sales.at(-1)!.date,
    hasTime: timed > body.length * 0.5,
    hasPrice: priced > sales.length * 0.3 || priced > body.length * 0.5,
    hasTicket: columns.ticket !== undefined,
    totals,
    ...(currency ? { currency } : {}),
  };
}

/** The kind of shop whose products sound most like these. */
export function kindFromProducts(names: string[]): string {
  const words = (s: string) => s.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  const sold = new Set(names.flatMap(words));
  const more: Record<string, string> = {
    cafe: "latte espresso cappuccino americano mocha cortado macchiato coffee matcha chai",
    bakery: "bread baguette scone loaf pastry farmhouse sourdough muffin",
    burger: "burger fries nuggets wrap pizza taco",
    bar: "beer lager ale wine gin rum whisky vodka cocktail",
    salon: "haircut colour color blowdry treatment highlights nails",
    barber: "shave beard fade trim",
    clothing: "shirt dress jeans jacket shoes skirt hoodie",
    bookshop: "book novel paperback hardback",
    florist: "bouquet roses tulips stems orchid",
    grocery: "milk eggs rice fruit vegetables cheese cereal",
    icecream: "scoop gelato sundae cone",
    bubbletea: "boba pearls oolong taro",
    hardware: "screws paint drill hammer nails bulb",
    gift: "candle toy mug gift",
    sarisari: "noodles load sachet",
  };
  const score = KINDS.map((k) => {
    const strong = new Set((more[k.id] ?? "").split(" ")),
      weak = new Set(k.products.flatMap(([n]) => words(n)));
    return { id: k.id, n: [...sold].reduce((s, w) => s + (strong.has(w) ? 2 : weak.has(w) ? 1 : 0), 0) };
  }).sort((x, y) => y.n - x.n)[0]!;
  return score.n ? score.id : "gift";
}

/** Replaces the guesses in a draft with what the sales show. Costs, staff and rent stay guesses, because sales do not contain them. */
export function applySales(draft: Draft, r: Reading): Draft {
  const { business, demand } = fitBusiness(r.sales, {
    name: draft.name,
    kind: draft.kind,
    currency: draft.currency,
    maxProducts: 12,
  });
  const top = Math.max(...business.products.map((p) => p.share));
  const guess = draft.products.reduce((s, p) => s + p.unitCost / p.price, 0) / draft.products.length;
  const serve = Math.round(
    draft.products.reduce((s, p) => s + p.serveSeconds * p.popularity, 0) /
      draft.products.reduce((s, p) => s + p.popularity, 0),
  );
  const fallback = draft.products.reduce((s, p) => s + p.price, 0) / draft.products.length;
  // Daily totals count items, so the usual basket for this kind of shop turns them into customers.
  const perDay = r.totals ? demand.perDay.map((n) => n / draft.itemsPerVisit) : demand.perDay;
  const open = perDay.filter((n) => n > 0);
  const average = open.reduce((x, y) => x + y, 0) / Math.max(1, open.length);
  const one = (n: number) => Math.round(n * 10) / 10;
  const next = {
    ...draft,
    products: business.products.map((p) => {
      const price = r.hasPrice && p.price > 0 ? p.price : Math.round(fallback * 100) / 100;
      const like = draft.products.find((q) => p.name.toLowerCase().includes(q.name.toLowerCase().split(" ")[0]!));
      return {
        name: p.name,
        price,
        unitCost: Math.round(price * (like ? like.unitCost / like.price : guess) * 100) / 100,
        popularity: Math.max(0.1, Math.round((p.share / top) * 100) / 10),
        serveSeconds: like?.serveSeconds ?? serve,
        dailyStock: null,
      };
    }),
    open: r.hasTime
      ? business.open
      : WEEKDAYS.map((d) =>
          (perDay[d] ?? 0) > 0 ? (draft.open[d] ?? draft.open.find(Boolean) ?? { from: 9, to: 17 }) : null,
        ),
    customersPerDay: Math.max(1, one(average)),
    busiestDay: perDay.indexOf(Math.max(...perDay)) as 0,
    itemsPerVisit: r.totals
      ? draft.itemsPerVisit
      : Math.min(
          20,
          r.hasTicket
            ? Math.round(business.itemsPerVisit * 100) / 100
            : Math.max(1, Math.round(business.itemsPerVisit * 100) / 100),
        ),
    measured: {
      days: r.days,
      sales: r.sales.length,
      from: r.from,
      to: r.to,
      perDay: perDay.map(one),
      drift: Math.min(1, demand.drift),
      ...(r.hasTime ? { hourShape: business.hourShape } : {}),
      ...(r.hasPrice ? {} : { guessedPrices: true }),
    },
  };
  return sizeToSales(next);
}

export const dailyAverage = (sales: Sale[]) => {
  const d = customersPerDay(sales);
  return fitDemand(d).perDay;
};
