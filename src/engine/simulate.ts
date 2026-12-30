import {
  crowdOf,
  DEFAULT_SPREAD,
  drawAssumptions,
  drawCustomers,
  EXPECTED,
  reachCap,
  runDay,
  type Spread,
} from "./day";
import { hash } from "./random";
import {
  answersTo,
  drawChoosing,
  drawStreet,
  NOTICES,
  runWorld,
  sawBefore,
  streetOf,
  WORTH_IT,
  type Answer,
  type AnswerKind,
  type Street,
} from "./rival";
import { applyChanges } from "./scenario";
import {
  LEAVE_REASONS,
  WEEKDAYS,
  type Business,
  type DayTotals,
  type LeaveReason,
  type RivalNews,
  type Scenario,
} from "./types";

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
  /** Customers who came over from a rival. */
  won?: number;
}
/** What a decision changes, compared with not taking it. */
export interface Effect {
  /** Average week with the decision. */
  after: WeekNumbers;
  /** Change in weekly profit across simulated futures: 10th, 50th and 90th percentile. */
  profitChange: Range;
  revenueChange: Range;
  servedChange: Range;
  /** Share of simulated futures in which the decision made more profit. */
  chanceBetter: number;
}
export interface Choice {
  kind: AnswerKind;
  /** What it adds to the rival's weekly profit, compared with doing nothing. For longer hours it is what your decision adds, because the rival could always have opened longer. */
  gain: number;
  /** What your decision would then be worth to you a week. */
  yours: number;
}
/** What a simulated rival does and what becomes of it. */
export interface RivalOutcome {
  /** True when the question also holds a decision, so there is something to answer. */
  decision: boolean;
  news: RivalNews;
  answer: AnswerKind;
  /** False when the decision hardly touches the rival, so it goes on as before. */
  noticed: boolean;
  /** Everything the rival could do, with nothing first. */
  choices: Choice[];
  /** Share of the futures it was tried in where no other answer was clearly better for the rival. */
  sure: number;
  /** The decision while the rival does nothing. Only there when it answers. */
  first?: Effect;
  /** The rival's own average week: without your decision, with it, and after its answer. */
  still: WeekNumbers | null;
  decided: WeekNumbers;
  answered: WeekNumbers;
}
export interface Outcome extends Effect {
  scenario: Scenario;
  /** Average week without the decision. */
  before: WeekNumbers;
  /** Every simulated change in weekly profit, sorted, for drawing the spread. */
  spread: number[];
  futures: number;
  seed: number;
  /** Only there when a rival shop was part of the test. The rest of the result is then what is left after its answer. */
  rival?: RivalOutcome;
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
  const street = streetOf(business, scenario.changes);
  if (street) return yield* futuresWithRival(street, scenario, { futures, seed, spread, weeks: options.weeks ?? 1 });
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
        const crowd = crowdOf(customers);
        add(x, runDay(business, business, day, customers, a, false, crowd), weeks);
        add(y, runDay(changed, business, day, customers, a, false, crowd), weeks);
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

/** Futures in which the rival tries each answer. Every answer meets the same customers, so this is enough to rank them. */
const TRIALS = 32;

const averageOf = (weeks: WeekNumbers[]) => {
  const total = emptyWeek();
  for (const w of weeks) merge(total, w, weeks.length);
  finishWait(total);
  return total;
};
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

/** The average of `after`, and how it differs from `before` future by future. */
function effectOf(before: WeekNumbers[], after: WeekNumbers[]): Effect & { spread: number[] } {
  const change = (pick: (w: WeekNumbers) => number) => after.map((w, f) => pick(w) - pick(before[f]!));
  const profit = change((w) => w.profit);
  return {
    after: averageOf(after),
    profitChange: range(profit),
    revenueChange: range(change((w) => w.revenue)),
    servedChange: range(change((w) => w.served)),
    chanceBetter: profit.filter((p) => p > 0).length / profit.length,
    spread: profit.sort((m, n) => m - n),
  };
}

/**
 * The same test with a rival in the street. First the rival tries each of its answers and keeps the one that earns
 * it the most. Then every future is played three times with the same people: without the decision, with it, and
 * after the answer.
 */
function* futuresWithRival(
  s: Street,
  scenario: Scenario,
  { futures, weeks, seed, spread }: Required<SimulateOptions>,
): Generator<undefined, Outcome> {
  const { still, decided } = s;
  const answers: Answer[] = s.decision
    ? answersTo(still.mine, decided.mine, decided.rival!)
    : [{ kind: "nothing" as const, shop: decided.rival! }];
  type Pair = { mine: WeekNumbers; rival: WeekNumbers };
  const before: Pair[] = [],
    after = new Map<AnswerKind, Pair[]>(answers.map((x) => [x.kind, []])),
    /** What the rival would earn with a step it could have taken without the decision. */
    anyway = new Map<AnswerKind, WeekNumbers[]>();

  const trials = answers.length > 1 ? Math.min(futures, TRIALS) : 0;
  /** Plays one future without the decision, and once with each of the given answers to it. */
  const play = (f: number, tried: typeof answers) => {
    const a = drawAssumptions(hash(seed, f), spread),
      ch = drawChoosing(hash(seed, f));
    const worlds = tried.map((x) => ({ mine: decided.mine, rival: x.shop }));
    const pair = (): Pair => ({ mine: emptyWeek(), rival: emptyWeek() });
    const x = pair(),
      ys = tried.map(pair),
      extra = f < trials ? tried.filter((t) => t.anyway) : [],
      zs = extra.map(emptyWeek);
    for (let w = 0; w < weeks; w++) {
      for (const day of WEEKDAYS) {
        const people = drawStreet(s, day, hash(hash(seed, f), w * 7 + day + 100), a, ch, [
          still,
          ...(s.was ? [s.was] : []),
          ...worlds,
        ]);
        const first = sawBefore(s, day, people, a, ch),
          usual = runWorld(s, still, day, people, a, ch, first),
          seen = first ?? usual.looked;
        add(x.mine, usual.mine, weeks);
        if (usual.rival) add(x.rival, usual.rival, weeks);
        worlds.forEach((world, n) => {
          const now = runWorld(s, world, day, people, a, ch, seen);
          add(ys[n]!.mine, now.mine, weeks);
          add(ys[n]!.rival, now.rival!, weeks);
        });
        extra.forEach((t, n) => {
          const now = runWorld(s, { mine: still.mine, rival: t.anyway! }, day, people, a, ch, seen);
          add(zs[n]!, now.rival!, weeks);
        });
      }
    }
    before[f] = x;
    tried.forEach((t, n) => (after.get(t.kind)![f] = ys[n]!));
    extra.forEach((t, n) => anyway.set(t.kind, [...(anyway.get(t.kind) ?? []), zs[n]!]));
  };
  for (let f = 0; f < trials; f++) {
    play(f, answers);
    yield;
  }
  let answer: AnswerKind = "nothing",
    noticed = false,
    sure = 1;
  const quiet = after.get("nothing")!;
  const gainIn = (kind: AnswerKind, f: number) =>
    after.get(kind)![f]!.rival.profit -
    quiet[f]!.rival.profit -
    Math.max(0, (anyway.get(kind)?.[f]?.profit ?? 0) - before[f]!.rival.profit) * (anyway.has(kind) ? 1 : 0);
  const gains = answers.map(({ kind }) => ({ kind, gain: mean(quiet.map((_, f) => gainIn(kind, f))) }));
  if (trials) {
    const was = averageOf(before.map((p) => p.rival)),
      now = averageOf(quiet.map((p) => p.rival));
    noticed =
      Math.abs(now.served - was.served) >= was.served * NOTICES ||
      Math.abs(now.profit - was.profit) >= Math.abs(was.profit) * NOTICES;
    const top = gains.reduce((x, y) => (y.gain > x.gain ? y : x));
    if (noticed && top.gain > now.revenue * WORTH_IT) answer = top.kind;
    const close = now.revenue * WORTH_IT,
      best = (f: number) => Math.max(...answers.map((x) => gainIn(x.kind, f)));
    sure = quiet.filter((_, f) => gainIn(answer, f) >= best(f) - close).length / trials;
  }
  const kept = answers.filter((x) => x.kind === "nothing" || x.kind === answer);
  for (let f = trials; f < futures; f++) {
    play(f, kept);
    yield;
  }

  const mine = (list: Pair[]) => list.map((p) => p.mine),
    rivals = (list: Pair[]) => list.map((p) => p.rival);
  const final = after.get(answer)!,
    first = effectOf(mine(before), mine(quiet)) as Effect & { spread?: number[] };
  // Only the final result draws its spread.
  delete first.spread;
  return {
    scenario,
    before: averageOf(mine(before)),
    ...effectOf(mine(before), mine(final)),
    futures,
    seed,
    rival: {
      decision: s.decision,
      news: s.news,
      answer,
      noticed,
      choices: gains.map((g) => ({
        ...g,
        // The answers it does not give were only tried in some of the futures.
        yours: mean(after.get(g.kind)!.map((p, f) => p.mine.profit - before[f]!.mine.profit)),
      })),
      sure,
      ...(answer === "nothing" ? {} : { first }),
      still: still.rival ? averageOf(rivals(before)) : null,
      decided: averageOf(rivals(quiet)),
      answered: averageOf(rivals(final)),
    },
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
/** Kept apart, so a week without a rival looks exactly as it always did. */
const addWon = (week: WeekNumbers, n: number | undefined) => {
  if (n) week.won = (week.won ?? 0) + n;
};

function add(week: WeekNumbers, day: DayTotals, weeks: number) {
  for (const k of SUMS) week[k] += day[k] / weeks;
  week.waitMinutes += day.waitSeconds / 60 / weeks;
  addWon(week, (day.won ?? 0) / weeks);
  for (const k of LEAVE_REASONS) week.lost[k] += day.lost[k] / weeks;
}

function merge(total: WeekNumbers, week: WeekNumbers, futures: number) {
  for (const k of SUMS) total[k] += week[k] / futures;
  total.waitMinutes += week.waitMinutes / futures;
  addWon(total, (week.won ?? 0) / futures);
  for (const k of LEAVE_REASONS) total.lost[k] += week.lost[k] / futures;
}

/** Turns total waiting minutes into the average wait of a served customer. */
function finishWait(week: WeekNumbers) {
  week.waitMinutes = week.served > 0 ? week.waitMinutes / week.served : 0;
}
