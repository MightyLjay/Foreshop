import { z } from "zod";
import {
  calibrate,
  MAX_CROWD,
  slug,
  TYPICAL_PRICE_SENSITIVITY,
  WEEKDAYS,
  type Business,
  type OpenHours,
  type Weekday,
} from "@/engine";
import { styleSchema } from "@/ask/business";
import { kindOf, KINDS, type Kind, type Rhythm } from "./kinds";

/** The busiest shop the simulator is meant for. */
export const MAX_CUSTOMERS = 1000;

/** A shop the way its owner would describe it. The builder edits this, and the engine's version is made from it. */
export const draftSchema = z.object({
  name: z.string().trim().min(1, "Give the shop a name").max(40),
  kind: z.string().trim().min(1).max(40),
  currency: z.string().min(1).max(4),
  customersPerDay: z
    .number()
    .min(1, "How many customers come on a normal day?")
    .max(
      MAX_CUSTOMERS,
      `Foreshop is made for small shops, with up to ${MAX_CUSTOMERS.toLocaleString("en-US")} customers a day`,
    ),
  busiestDay: z
    .number()
    .int()
    .min(0)
    .max(6)
    .transform((d) => d as Weekday),
  rhythm: z.enum(["morning", "midday", "evening", "even"]),
  products: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Every product needs a name").max(40),
        price: z.number().positive("Every product needs a price").max(1_000_000),
        unitCost: z.number().min(0).max(1_000_000),
        popularity: z.number().min(0.1).max(10),
        serveSeconds: z.number().min(0).max(28_800),
        dailyStock: z.number().int().min(0).max(100_000).nullable(),
      }),
    )
    .min(1, "Add at least one product")
    .max(16),
  open: z
    .array(
      z
        .object({ from: z.number().min(0).max(23.5), to: z.number().min(0.5).max(24) })
        .refine((h) => h.to > h.from, "Closing time must be after opening time")
        .nullable(),
    )
    .length(7)
    .refine((o) => o.some(Boolean), "The shop needs to open on at least one day"),
  staff: z.object({
    count: z.number().int().min(1).max(12),
    wagePerHour: z.number().min(0).max(100_000),
    title: z.string().trim().min(1).max(24),
  }),
  rentPerWeek: z.number().min(0).max(10_000_000),
  orderSeconds: z.number().min(0).max(3600),
  itemsPerVisit: z.number().min(1).max(20),
  patienceMinutes: z.number().min(1).max(120),
  stayMinutes: z.number().min(0).max(240),
  seats: z.number().int().min(0).max(60),
  style: styleSchema,
  /** Present when the numbers come from real sales instead of the owner's estimate. */
  measured: z
    .object({
      days: z.number().int(),
      sales: z.number().int(),
      from: z.string().max(10),
      to: z.string().max(10),
      perDay: z.array(z.number().min(0).max(5000)).length(7),
      drift: z.number().min(0).max(1),
      hourShape: z.array(z.number().min(0).max(1)).length(24).optional(),
      /** True when the sales had no prices, so the prices are still our guess. */
      guessedPrices: z.boolean().optional(),
    })
    .optional(),
});
export type Draft = z.infer<typeof draftSchema>;

/** Rough price levels, so first guesses look familiar. The owner sets the real prices. */
export const CURRENCIES: Record<string, { scale: number; wage: number; label: string; places: RegExp }> = {
  $: {
    scale: 1,
    wage: 1,
    label: "Dollar",
    places: /\b(usa?|america|new york|california|texas|canada|toronto|australia|sydney|singapore)\b/i,
  },
  "€": {
    scale: 0.9,
    wage: 0.95,
    label: "Euro",
    places:
      /\b(euros?|paris|france|berlin|germany|madrid|spain|barcelona|rome|italy|milan|lisbon|portugal|amsterdam|dublin|ireland|athens|greece)\b|€/i,
  },
  "£": {
    scale: 0.8,
    wage: 0.9,
    label: "Pound",
    places: /\b(uk|england|london|manchester|scotland|edinburgh|wales|britain)\b|£/i,
  },
  "₱": {
    scale: 26,
    wage: 6.2,
    label: "Philippine peso",
    places:
      /\b(philippines?|manila|cebu|quezon|davao|makati|taguig|pasig|baguio|iloilo|laguna|cavite|batangas|pesos?|sari-?sari)\b|₱/i,
  },
  "₹": {
    scale: 34,
    wage: 7,
    label: "Indian rupee",
    places: /\b(india|mumbai|delhi|bangalore|bengaluru|chennai|rupees?)\b|₹/i,
  },
  "¥": { scale: 120, wage: 80, label: "Yen", places: /\b(japan|tokyo|osaka|kyoto|yen)\b|¥/i },
};
const nice = (n: number) => {
  const step = n >= 500 ? 50 : n >= 100 ? 10 : n >= 20 ? 1 : n >= 10 ? 0.5 : 0.1;
  return Math.max(step, Math.round(n / step) * step);
};
const cents = (n: number) => Math.round(n * 100) / 100;

/** A placeholder in the style of a shop sign, until the owner types the real name. */
export const signName = (k: Kind) => `The ${k.label.replace(/\b[a-z]/g, (c) => c.toUpperCase())}`;

/** A small shop usually keeps about this much of its sales. Used only to guess a first value for rent and bills. */
const TYPICAL_KEPT = 0.13;
export function guessRent(d: Omit<Draft, "rentPerWeek">): number {
  const days = d.open.filter((h) => h !== null);
  const weight = d.products.reduce((s, p) => s + p.popularity, 0);
  const per = (f: (p: Draft["products"][number]) => number) =>
    d.products.reduce((s, p) => s + f(p) * p.popularity, 0) / weight;
  const units = d.customersPerDay * days.length * d.itemsPerVisit;
  const sales = units * per((p) => p.price);
  const wages = days.reduce((s, h) => s + h.to - h.from, 0) * d.staff.count * d.staff.wagePerHour;
  const left = sales * (1 - TYPICAL_KEPT) - units * per((p) => p.unitCost) - wages;
  const guess = Math.max(sales * 0.04, left);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(guess)) - 1);
  return Math.round(guess / step) * step;
}

export function draftFrom(k: Kind, currency = "$", name = signName(k)): Draft {
  const c = CURRENCIES[currency] ?? CURRENCIES.$!;
  const [from, to, closed] = k.hours;
  // Where prices are high next to wages, the same takings need fewer customers.
  const busy = Math.max(0.5, Math.min(1, Math.sqrt(c.wage / c.scale)));
  const d = {
    name,
    kind: k.id,
    currency,
    customersPerDay: Math.round(k.customers * busy),
    busiestDay: k.busiest as Weekday,
    rhythm: k.rhythm,
    products: k.products.map(([n, price, cost, popularity, serveSeconds, stock]) => {
      const p = cents(nice(price * c.scale));
      return {
        name: n,
        price: p,
        unitCost: cents(p * cost),
        popularity,
        serveSeconds,
        dailyStock: stock ? Math.max(1, Math.round(stock * busy)) : null,
      };
    }),
    open: WEEKDAYS.map((d) => (closed.includes(d) ? null : { from, to })),
    staff: { count: k.staff[0], wagePerHour: cents(nice(k.staff[1] * c.wage)), title: k.staff[2] },
    orderSeconds: k.orderSeconds,
    itemsPerVisit: k.items,
    patienceMinutes: k.patience,
    stayMinutes: k.stay,
    seats: k.seats,
    style: k.style,
  };
  return { ...d, rentPerWeek: guessRent(d) };
}

/** Switches to another kind of shop. Sales data and the name are the owner's own, so they stay. */
export function changeKind(d: Draft, id: string): Draft {
  const next = draftFrom(kindOf(id), d.currency);
  const named = KINDS.some((k) => signName(k) === d.name) ? next.name : d.name;
  if (!d.measured) return { ...next, name: named };
  return sizeToSales({
    ...next,
    name: named,
    products: d.products,
    open: d.open,
    customersPerDay: d.customersPerDay,
    busiestDay: d.busiestDay,
    itemsPerVisit: d.itemsPerVisit,
    measured: d.measured,
  });
}

/** Enough people for the busiest hour, so a quiet kiosk does not start with a big shop's payroll, and bills to match. */
export function sizeToSales(d: Draft): Draft {
  const weight = d.products.reduce((s, p) => s + p.popularity, 0);
  const serve = d.products.reduce((s, p) => s + p.serveSeconds * p.popularity, 0) / weight;
  const busiest = d.customersPerDay * 1.3 * Math.max(...hourShapeOf(d));
  const next = {
    ...d,
    staff: {
      ...d.staff,
      count: Math.min(8, Math.max(1, Math.ceil((busiest * (d.orderSeconds + d.itemsPerVisit * serve)) / 3600 / 0.75))),
    },
  };
  return { ...next, rentPerWeek: guessRent(next) };
}

/** Prices that still look like our guesses follow the currency. Real ones from sales do not. */
export function changeCurrency(d: Draft, currency: string): Draft {
  const a = CURRENCIES[d.currency] ?? CURRENCIES.$!,
    b = CURRENCIES[currency] ?? CURRENCIES.$!;
  const price = (n: number) => cents(nice((n * b.scale) / a.scale));
  const real = d.measured && !d.measured.guessedPrices;
  const next = {
    ...d,
    currency,
    products: real
      ? d.products
      : d.products.map((p) => {
          const to = price(p.price);
          return { ...p, price: to, unitCost: cents((p.unitCost / p.price) * to) };
        }),
    staff: { ...d.staff, wagePerHour: cents(nice((d.staff.wagePerHour * b.wage) / a.wage)) },
  };
  return { ...next, rentPerWeek: guessRent(next) };
}

const WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  myself: 1,
  alone: 1,
  just: 1,
};

/** Builds a first draft from a sentence, with no AI. It picks the closest kind of shop and keeps any details it recognises. */
export function draftFromText(text: string, currency = "$"): Draft {
  const t = text.trim();
  // The word that comes first is usually the main business: "a bookshop with a small café".
  const ranked = KINDS.map((k) => ({ k, at: t.search(k.match) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at);
  const kind = ranked[0]?.k ?? kindOf(/\b(shop|store|sell)/i.test(t) ? "gift" : "cafe");
  const place = Object.entries(CURRENCIES).find(([, c]) => c.places.test(t))?.[0];
  const called =
    t
      .match(/\b(?:called|named)\s+["“']?([^"”',.]{2,38})/i)?.[1]
      ?.trim()
      .replace(/\s+(with|in|on|that|and we|we|open|selling)\b.*$/i, "") ?? t.match(/["“]([^"”]{2,38})["”]/)?.[1];
  const d = draftFrom(kind, place ?? currency, called || signName(kind));

  const staff = t.match(
    /\b(\d+|one|two|three|four|five|six|seven|eight)\s+(?:full-time |part-time )?(?:staff|people|employees?|workers?|baristas?|bakers?|cooks?|servers?|stylists?|barbers?|assistants?|cashiers?|chairs)\b/i,
  );
  if (staff?.[1]) d.staff.count = Math.min(12, Math.max(1, WORDS[staff[1].toLowerCase()] ?? Number(staff[1])));
  else if (/\b(by myself|on my own|just me|alone)\b/i.test(t)) d.staff.count = 1;
  const people = t.match(
    /\b(?:about |around |roughly )?(\d{1,4})\s+(?:customers?|people|visitors?|clients?|guests?|orders?)\s*(?:a|per|each|every)\s*day/i,
  );
  if (people?.[1]) d.customersPerDay = Math.min(MAX_CUSTOMERS, Math.max(1, Number(people[1])));
  const hours = t.match(
    /\b(\d{1,2})(?::\d{2})?\s*(am|pm)?\s*(?:to|until|till|-|–)\s*(\d{1,2})(?::\d{2})?\s*(am|pm)?\b/i,
  );
  if (hours) {
    let from = Number(hours[1]),
      to = Number(hours[3]);
    if (hours[2]?.toLowerCase() === "pm" && from < 12) from += 12;
    if (hours[4]?.toLowerCase() === "pm" ? to < 12 : !hours[4] && to <= from) to += 12;
    if (from < to && to <= 24) d.open = d.open.map((h) => (h ? { from, to } : null));
  }
  return d;
}

const CURVES: Record<Rhythm, (x: number) => number> = {
  morning: (x) => Math.exp(-(((x - 0.36) / 0.3) ** 2)) + 0.18,
  midday: (x) => Math.exp(-(((x - 0.52) / 0.3) ** 2)) + 0.2,
  evening: (x) => 0.55 * Math.exp(-(((x - 0.22) / 0.14) ** 2)) + Math.exp(-(((x - 0.72) / 0.22) ** 2)) + 0.16,
  even: () => 1,
};

const averageOf = (xs: number[]) => {
  const on = xs.filter((x) => x > 0);
  return on.reduce((a, b) => a + b, 0) / Math.max(1, on.length) || 1;
};

/** The share of a day's customers who come in each hour, from real sales when there are any. */
function hourShapeOf(d: Draft): number[] {
  const typical = d.open.filter((h): h is OpenHours => h !== null);
  const from = Math.min(...typical.map((h) => h.from)),
    to = Math.max(...typical.map((h) => h.to));
  const raw = Array.from({ length: 24 }, (_, h) => {
    const x = (h + 0.5 - from) / (to - from);
    const inside = CURVES[d.rhythm](Math.min(1, Math.max(0, x)));
    // Nobody knows the demand outside opening hours, so it fades by half each hour.
    return inside * (x < 0 ? 0.5 ** (from - h - 0.5 + 1) : x > 1 ? 0.5 ** (h + 0.5 - to + 1) : 1);
  });
  const shape = d.measured?.hourShape?.some((v) => v > 0) ? d.measured.hourShape : raw;
  const sum = shape.reduce((a, b) => a + b, 0);
  return shape.map((v) => v / sum);
}

/** Turns the owner's description into the numbers the engine needs. */
export function toBusiness(d: Draft, exact = true): Business {
  const hourShape = hourShapeOf(d);
  const served = WEEKDAYS.map((day) => {
    if (!d.open[day]) return 0;
    // A day with sales keeps its own number, scaled if the owner changed the average.
    const seen = d.measured?.perDay[day];
    if (d.measured && seen) return seen * (d.customersPerDay / averageOf(d.measured.perDay));
    const gap = Math.min(Math.abs(day - d.busiestDay), 7 - Math.abs(day - d.busiestDay));
    return d.customersPerDay * ([1.35, 1.08, 0.94, 0.9][gap] ?? 0.9);
  });
  const ids = new Set<string>();
  const b: Business = {
    name: d.name,
    kind: d.kind,
    currency: d.currency,
    hourShape,
    open: d.open,
    staff: d.staff,
    products: d.products.map((p) => {
      let id = slug(p.name) || "product";
      for (let n = 2; ids.has(id); n++) id = `${slug(p.name) || "product"}-${n}`;
      ids.add(id);
      return {
        id,
        name: p.name,
        price: p.price,
        refPrice: p.price,
        unitCost: p.unitCost,
        share: p.popularity,
        serveSeconds: p.serveSeconds,
        dailyStock: p.dailyStock,
      };
    }),
    demand: served.map((n, day) => {
      const h = d.open[day];
      if (!h) return d.customersPerDay * 0.8;
      // Half an hour of opening catches half of that hour's customers.
      const caught = hourShape.reduce((s, v, i) => s + v * Math.max(0, Math.min(i + 1, h.to) - Math.max(i, h.from)), 0);
      return Math.min(MAX_CROWD, n / Math.max(0.05, caught));
    }),
    orderSeconds: d.orderSeconds,
    itemsPerVisit: d.itemsPerVisit,
    patienceMinutes: d.patienceMinutes,
    priceSensitivity: TYPICAL_PRICE_SENSITIVITY,
    switchChance: 0.45,
    fixedCostPerDay: d.rentPerWeek / 7,
    stayMinutes: d.stayMinutes,
    seats: d.seats,
  };
  return exact ? calibrate(b, served, 3) : b;
}
