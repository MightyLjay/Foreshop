import { slug } from "./scenario";
import { calibrate } from "./simulate";
import type { Business, OpenHours, Product } from "./types";
import { WEEKDAYS } from "./types";

/** One sold line. `ticket` groups lines bought together; without it each line is one customer. */
export interface Sale {
  date: string;
  hour: number;
  product: string;
  price: number;
  ticket?: string;
}

/**
 * How strongly customers of one small shop are assumed to react to its prices, until the shop has
 * evidence of its own. Research on eating out finds that a 1% rise loses 0.7–0.8% of demand
 * (Andreyeva, Long & Brownell 2010; Okrent & Alston 2012), but that is for every restaurant at once.
 * Customers of a single shop can also go next door, so it starts higher, with a wide range around it.
 */
export const TYPICAL_PRICE_SENSITIVITY = 1.2;

export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sd = (xs: number[]) => {
  const m = mean(xs);
  return xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) : 0;
};

export function customersPerDay(sales: Sale[]): Map<string, number> {
  const days = new Map<string, Set<string>>();
  sales.forEach((s, i) => {
    const set = days.get(s.date) ?? new Set<string>();
    set.add(s.ticket ?? `line-${i}`);
    days.set(s.date, set);
  });
  return new Map([...days].sort(([a], [b]) => a.localeCompare(b)).map(([d, set]) => [d, set.size]));
}

export interface DemandFit {
  /** Expected customers on each weekday. */
  perDay: number[];
  /** Typical relative change between one four-week block and the next. */
  drift: number;
  daysUsed: number;
}

/** Recent level times weekday pattern. Deliberately simple, so every number can be explained. */
export function fitDemand(daily: Map<string, number>, recentDays = 56): DemandFit {
  const dates = [...daily.keys()];
  const last = dates.at(-1);
  if (!last) return { perDay: WEEKDAYS.map(() => 0), drift: 0.25, daysUsed: 0 };
  const overall = mean([...daily.values()]);

  const first = Date.parse(`${dates[0]}T00:00:00Z`);
  const weeks = new Set(dates.map((x) => Math.floor((Date.parse(`${x}T00:00:00Z`) - first) / (7 * 864e5)))).size;

  // Weekday factors are pulled toward 1 when there are few examples of that day.
  const factor = WEEKDAYS.map((d) => {
    const xs = dates.filter((x) => weekdayOf(x) === d).map((x) => daily.get(x) ?? 0);
    // One stray Sunday in months of sales, such as a private event, does not make the shop open on Sundays.
    if (xs.length < weeks / 4 || xs.length === 0) return 0;
    return (xs.length * (mean(xs) / overall) + 4) / (xs.length + 4);
  });

  const start = addDays(last, -(recentDays - 1));
  const adjusted = dates
    .filter((d) => d >= start && (factor[weekdayOf(d)] ?? 0) > 0)
    .map((d) => (daily.get(d) ?? 0) / Math.max(0.1, factor[weekdayOf(d)] ?? 1));
  const level = mean(adjusted);

  const blocks: number[] = [];
  for (let end = last; end > (dates[0] ?? last); end = addDays(end, -28)) {
    const xs = dates.filter((d) => d <= end && d > addDays(end, -28)).map((d) => daily.get(d) ?? 0);
    if (xs.length >= 14) blocks.unshift(mean(xs));
  }
  const steps = blocks.slice(1).map((b, i) => Math.log(b / (blocks[i] ?? b)));
  // Few blocks say little about how much trade swings, so keep a sensible minimum.
  const drift = steps.length >= 2 ? Math.max(0.1, sd([...steps, ...steps.map((s) => -s)])) : 0.2;

  return { perDay: factor.map((f) => f * level), drift, daysUsed: dates.length };
}

export interface FitOptions {
  name: string;
  kind: string;
  currency: string;
  /** Unit cost as a share of price, used when real costs are unknown. */
  costShare?: number;
  staff?: Business["staff"];
  serveSeconds?: number;
  orderSeconds?: number;
  patienceMinutes?: number;
  fixedCostPerDay?: number;
  stayMinutes?: number;
  seats?: number;
  priceSensitivity?: number;
  maxProducts?: number;
}

/** Builds a business the engine can run from a plain list of sales. */
export function fitBusiness(sales: Sale[], o: FitOptions): { business: Business; demand: DemandFit } {
  const daily = customersPerDay(sales);
  const demand = fitDemand(daily);
  const last = [...daily.keys()].at(-1) ?? "";
  const recent = sales.filter((s) => s.date > addDays(last || "2000-01-01", -56));

  const customers = new Set(recent.map((s, i) => s.ticket ?? `line-${i}`)).size;
  const counts = new Map<string, Sale[]>();
  for (const s of recent) counts.set(s.product, [...(counts.get(s.product) ?? []), s]);
  const products: Product[] = [...counts]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, o.maxProducts ?? 12)
    .map(([name, rows]) => {
      const price = typicalPrice(rows);
      return {
        id: slug(name),
        name,
        price,
        refPrice: price,
        unitCost: Math.round(price * (o.costShare ?? 0.35) * 100) / 100,
        share: rows.length / recent.length,
        serveSeconds: o.serveSeconds ?? 60,
        dailyStock: null,
      };
    });

  const { shape, open } = fitHours(sales, demand.perDay);
  const covered = (h: OpenHours | null) =>
    h ? shape.reduce((s, v, i) => s + (i + 0.5 > h.from && i + 0.5 < h.to ? v : 0), 0) : 0;
  const typicalDay = mean(demand.perDay.filter((x) => x > 0));

  const draft: Business = {
    name: o.name,
    kind: o.kind,
    currency: o.currency,
    products,
    hourShape: shape,
    open,
    demand: WEEKDAYS.map((d) => {
      const c = covered(open[d] ?? null);
      // A day with no sales history is an assumption: a little quieter than a typical day.
      return c > 0 ? (demand.perDay[d] ?? 0) / c : typicalDay * 0.8;
    }),
    staff: o.staff ?? { count: 2, wagePerHour: 0, title: "staff" },
    orderSeconds: o.orderSeconds ?? 30,
    itemsPerVisit: customers ? Math.max(1, recent.length / customers) : 1,
    patienceMinutes: o.patienceMinutes ?? 6,
    priceSensitivity: o.priceSensitivity ?? TYPICAL_PRICE_SENSITIVITY,
    switchChance: 0.45,
    fixedCostPerDay: o.fixedCostPerDay ?? 0,
    stayMinutes: o.stayMinutes ?? 0,
    seats: o.seats ?? 0,
  };
  return { business: calibrate(draft, demand.perDay), demand };
}

/** The most common price in the most recent rows, so old prices do not blur a change. */
function typicalPrice(rows: Sale[]): number {
  const recent = rows.slice(-12);
  const n = new Map<number, number>();
  for (const r of recent) n.set(r.price, (n.get(r.price) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
}

function fitHours(sales: Sale[], perDay: number[]) {
  const counts = new Array<number>(24).fill(0);
  for (const s of sales) counts[s.hour] = (counts[s.hour] ?? 0) + 1;
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  // Ignore stray records, such as a sale logged at 1 a.m.
  const busy = counts.map((c) => c / total >= 0.004);
  const first = Math.max(0, busy.indexOf(true));
  const last = Math.max(first, busy.lastIndexOf(true));

  // Demand outside opening hours is unknown. Assume it fades by half each hour.
  const shape = counts.map((c, h) => {
    if (h >= first && h <= last) return Math.max(c, total * 0.001);
    const edge = h < first ? (counts[first] ?? 0) : (counts[last] ?? 0);
    return edge * 0.5 ** (h < first ? first - h : h - last);
  });
  const sum = shape.reduce((a, b) => a + b, 0);
  return {
    shape: shape.map((v) => v / sum),
    open: WEEKDAYS.map((d) => ((perDay[d] ?? 0) > 0 ? { from: first, to: last + 1 } : null)),
  };
}

export interface Belief {
  mean: number;
  spread: number;
}

/**
 * Reality check: combines what we believed about price sensitivity with what happened after a
 * real price change. `noise` is how much sales normally swing by themselves. A noisy result
 * moves the belief only a little.
 */
export function learnPriceSensitivity(belief: Belief, priceRatio: number, salesRatio: number, noise: number): Belief {
  const move = priceRatio - 1;
  if (Math.abs(move) < 0.005) return belief;
  return weigh(belief, -Math.log(salesRatio) / move, noise / Math.abs(move));
}

/** Combines a belief with one new observation. The more certain of the two counts for more. */
export function weigh(belief: Belief, seen: number, seenSpread: number): Belief {
  const w = belief.spread ** 2 / (belief.spread ** 2 + seenSpread ** 2);
  return {
    mean: Math.min(3, Math.max(0.05, belief.mean + w * (seen - belief.mean))),
    spread: Math.sqrt((1 - w) * belief.spread ** 2),
  };
}
