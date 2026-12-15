import { DEFAULT_SPREAD, drawAssumptions, drawCustomers, EXPECTED, reachCap, runDay, type Spread } from "./day";
import { hash } from "./random";
import { applyChanges } from "./scenario";
import type { Business, DayTotals, LeaveReason, Scenario } from "./types";
import { WEEKDAYS } from "./types";

export const WEEKS_AHEAD = 26;

export interface Range { low: number; likely: number; high: number }
export interface WeekNumbers {
  profit: number; revenue: number; served: number; gained: number; waitMinutes: number;
  goodsCost: number; wasteCost: number; wages: number; fixed: number;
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

export interface SimulateOptions { futures?: number; weeks?: number; seed?: number; spread?: Spread }

export function simulate(business: Business, scenario: Scenario, options: SimulateOptions = {}): Outcome {
  const { futures = 160, weeks = 2, seed = 20261216, spread = DEFAULT_SPREAD } = options;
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
  }
  finishWait(before);
  finishWait(after);

  return {
    scenario, before, after,
    profitChange: range(profit), revenueChange: range(revenue), servedChange: range(served),
    chanceBetter: profit.filter((p) => p > 0).length / futures,
    spread: [...profit].sort((m, n) => m - n),
    futures, seed,
  };
}

/** Expected served customers for each weekday, averaged over several simulated weeks. */
export function expectedServed(business: Business, weeks = 24, seed = 5): number[] {
  return WEEKDAYS.map((day) => {
    let total = 0;
    for (let w = 0; w < weeks; w++) {
      total += runDay(business, business, day, drawCustomers(business, day, hash(seed, w * 7 + day), EXPECTED, 1)).served;
    }
    return total / weeks;
  });
}

/**
 * Sales records only show people who were served. This raises demand until the simulated
 * shop serves as many people as the real one did, so queue losses are included.
 */
export function calibrate(business: Business, servedPerDay: number[], rounds = 4): Business {
  let b = { ...business, demand: [...business.demand] };
  for (let i = 0; i < rounds; i++) {
    const got = expectedServed(b);
    b = {
      ...b,
      demand: b.demand.map((d, day) => {
        const target = servedPerDay[day] ?? 0;
        const now = got[day] ?? 0;
        if (!b.open[day] || target <= 0 || now <= 0) return d;
        return d * Math.min(1.6, Math.max(0.6, target / now));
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

export function range(values: number[]): Range {
  const s = [...values].sort((a, b) => a - b);
  return { low: quantile(s, 0.1), likely: quantile(s, 0.5), high: quantile(s, 0.9) };
}

function emptyWeek(): WeekNumbers {
  return {
    profit: 0, revenue: 0, served: 0, gained: 0, waitMinutes: 0, goodsCost: 0, wasteCost: 0, wages: 0, fixed: 0,
    lost: { price: 0, queue: 0, soldout: 0, closed: 0, missing: 0 },
  };
}

const SUMS = ["profit", "revenue", "served", "gained", "goodsCost", "wasteCost", "wages", "fixed"] as const;

function add(week: WeekNumbers, day: DayTotals, weeks: number) {
  for (const k of SUMS) week[k] += day[k] / weeks;
  week.waitMinutes += day.waitSeconds / 60 / weeks;
  for (const k of Object.keys(week.lost) as LeaveReason[]) week.lost[k] += day.lost[k] / weeks;
}

function merge(total: WeekNumbers, week: WeekNumbers, futures: number) {
  for (const k of SUMS) total[k] += week[k] / futures;
  total.waitMinutes += week.waitMinutes / futures;
  for (const k of Object.keys(total.lost) as LeaveReason[]) total.lost[k] += week.lost[k] / futures;
}

/** Turns total waiting minutes into the average wait of a served customer. */
function finishWait(week: WeekNumbers) {
  week.waitMinutes = week.served > 0 ? week.waitMinutes / week.served : 0;
}
