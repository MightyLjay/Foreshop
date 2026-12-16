import { DEFAULT_SPREAD, drawAssumptions, drawCustomers, EXPECTED, reachCap, runDay, type Spread } from "./day";
import { hash } from "./random";
import { applyChanges } from "./scenario";
import { LEAVE_REASONS, WEEKDAYS, type Business, type DayTotals, type LeaveReason, type Scenario } from "./types";

export const WEEKS_AHEAD = 26;

export interface Range {
  low: number;
  likely: number;
  high: number;
}
export interface WeekNumbers {
  profit: number;
  revenue: number;
  served: number;
  gained: number;
  moved: number;
  waitMinutes: number;
  goodsCost: number;
  prepaid: number;
  wasteCost: number;
  wages: number;
  fixed: number;
  lost: Record<LeaveReason, number>;
}
export interface Outcome {
  scenario: Scenario;
  /** Average week in each version of the shop. */
  before: WeekNumbers;
  after: WeekNumbers;
  /** Change in weekly profit across simulated futures: 10th, 50th and 90th percentile. */
  profitChange: Range;
  revenueChange: Range;
  servedChange: Range;
  /** Share of simulated futures in which the decision made more profit. */
  chanceBetter: number;
  /** Every simulated change in weekly profit, sorted, for drawing the spread. */
  spread: number[];
  futures: number;
  seed: number;
}

export interface SimulateOptions {
  futures?: number;
  weeks?: number;
  seed?: number;
  spread?: Spread;
}

/** Runs a test without stopping. For the browser's background worker and for scripts. */
export function simulate(business: Business, scenario: Scenario, options: SimulateOptions = {}): Outcome {
  const steps = futuresOf(business, scenario, options);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** The same test, but it lets other work through every few milliseconds, so one long test never holds up a server. */
export async function simulateInTurns(
  business: Business,
  scenario: Scenario,
  options: SimulateOptions = {},
): Promise<Outcome> {
  const steps = futuresOf(business, scenario, options);
  let since = performance.now();
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
    if (performance.now() - since > 20) {
      await new Promise((r) => setTimeout(r, 0));
      since = performance.now();
    }
  }
}

/** A busy shop's week is already steady, so one is enough. A quiet shop needs two to smooth out luck. */
const weeksFor = (b: Business) => (b.demand.reduce((s, d, i) => s + (b.open[i] ? d : 0), 0) > 5000 ? 1 : 2);

function* futuresOf(business: Business, scenario: Scenario, options: SimulateOptions): Generator<undefined, Outcome> {
  const { futures = 160, weeks = weeksFor(business), seed = 20261216, spread = DEFAULT_SPREAD } = options;
  const changed = applyChanges(business, scenario.changes);
  const before = emptyWeek();
  const after = emptyWeek();
  const profit: number[] = [];
  const revenue: number[] = [];
  const served: number[] = [];

  for (let f = 0; f < futures; f++) {
    const a = drawAssumptions(hash(seed, f), spread);
    const cap = Math.max(reachCap(business, a), reachCap(changed, a));
    const x = emptyWeek();
    const y = emptyWeek();
    for (let w = 0; w < weeks; w++) {
      for (const day of WEEKDAYS) {
        // The same people walk past both versions of the shop.
        const customers = drawCustomers(business, day, hash(hash(seed, f), w * 7 + day + 100), a, cap);
        add(x, runDay(business, business, day, customers, a), weeks);
        add(y, runDay(changed, business, day, customers, a), weeks);
      }
    }
    profit.push(y.profit - x.profit);
    revenue.push(y.revenue - x.revenue);
    served.push(y.served - x.served);
    merge(before, x, futures);
    merge(after, y, futures);
    yield;
  }
  finishWait(before);
  finishWait(after);

  return {
    scenario,
    before,
    after,
    profitChange: range(profit),
    revenueChange: range(revenue),
    servedChange: range(served),
    chanceBetter: profit.filter((p) => p > 0).length / futures,
    spread: [...profit].sort((m, n) => m - n),
    futures,
    seed,
  };
}

/** Expected served customers for each weekday, averaged over several simulated weeks. */
export function expectedServed(
  business: Business,
  weeks = Math.ceil(Math.min(24, Math.max(4, (24 * 300) / Math.max(1, ...business.demand)))),
  seed = 5,
): number[] {
  return WEEKDAYS.map((day) => {
    let total = 0;
    for (let w = 0; w < weeks; w++) {
      total += runDay(
        business,
        business,
        day,
        drawCustomers(business, day, hash(seed, w * 7 + day), EXPECTED, 1),
      ).served;
    }
    return total / weeks;
  });
}

/** No day draws a bigger crowd than this. It keeps a test to a few seconds, and no small shop comes near it. */
export const MAX_CROWD = 3000;
/** Hidden queue losses may raise demand this much at most. */
const MAX_RAISE = 1.5;

/**
 * Sales records only show people who were served. This raises demand until the simulated
 * shop serves as many people as the real one did, so queue losses are included. When the staff are
 * already busy all day, more demand changes nothing, so it stops there instead of inventing a crowd
 * that a later "hire someone" test would turn into imaginary profit.
 */
export function calibrate(business: Business, servedPerDay: number[], rounds = 4): Business {
  const start = business.demand.map((d) => Math.min(MAX_CROWD, d));
  let b = { ...business, demand: [...start] };
  let before: { demand: number[]; got: number[] } | null = null;
  const full = new Set<number>();
  for (let i = 0; i < rounds; i++) {
    const got = expectedServed(b);
    const last = before;
    before = { demand: b.demand, got };
    b = {
      ...b,
      demand: b.demand.map((d, day) => {
        const target = servedPerDay[day] ?? 0,
          now = got[day] ?? 0;
        if (!b.open[day] || target <= 0 || now <= 0 || full.has(day)) return d;
        const tried = last ? d / (last.demand[day] || d) - 1 : 0,
          gained = last ? now / (last.got[day] || now) - 1 : 0;
        if (target > now && tried > 0.03 && gained < tried * 0.35) {
          full.add(day);
          return last!.demand[day]!;
        }
        return Math.min(MAX_CROWD, (start[day] ?? d) * MAX_RAISE, d * Math.min(1.6, Math.max(0.6, target / now)));
      }),
    };
  }
  return b;
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const a = sorted[lo] ?? 0;
  const b = sorted[Math.min(sorted.length - 1, lo + 1)] ?? a;
  return a + (b - a) * (at - lo);
}

/**
 * The middle 80% of outcomes, with the average as the likely value. The table of both shops shows
 * averages too, so the headline is always exactly the difference between its two columns.
 */
export function range(values: number[]): Range {
  const s = [...values].sort((a, b) => a - b);
  const likely = s.reduce((sum, v) => sum + v, 0) / Math.max(1, s.length);
  return { low: Math.min(likely, quantile(s, 0.1)), likely, high: Math.max(likely, quantile(s, 0.9)) };
}

function emptyWeek(): WeekNumbers {
  return {
    profit: 0,
    revenue: 0,
    served: 0,
    gained: 0,
    moved: 0,
    waitMinutes: 0,
    goodsCost: 0,
    prepaid: 0,
    wasteCost: 0,
    wages: 0,
    fixed: 0,
    lost: Object.fromEntries(LEAVE_REASONS.map((r) => [r, 0])) as Record<LeaveReason, number>,
  };
}

const SUMS = [
  "profit",
  "revenue",
  "served",
  "gained",
  "moved",
  "goodsCost",
  "prepaid",
  "wasteCost",
  "wages",
  "fixed",
] as const;

function add(week: WeekNumbers, day: DayTotals, weeks: number) {
  for (const k of SUMS) week[k] += day[k] / weeks;
  week.waitMinutes += day.waitSeconds / 60 / weeks;
  for (const k of LEAVE_REASONS) week.lost[k] += day.lost[k] / weeks;
}

function merge(total: WeekNumbers, week: WeekNumbers, futures: number) {
  for (const k of SUMS) total[k] += week[k] / futures;
  total.waitMinutes += week.waitMinutes / futures;
  for (const k of LEAVE_REASONS) total.lost[k] += week.lost[k] / futures;
}

/** Turns total waiting minutes into the average wait of a served customer. */
function finishWait(week: WeekNumbers) {
  week.waitMinutes = week.served > 0 ? week.waitMinutes / week.served : 0;
}
