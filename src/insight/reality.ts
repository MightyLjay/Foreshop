import { BURSTINESS, DEFAULT_SPREAD, learnPriceSensitivity, TYPICAL_PRICE_SENSITIVITY, type Belief, type Business, type Change, type Outcome, type Spread } from "@/engine";

/** What really happened after a decision was made. */
export interface Actual {
  /** Owners know either how many customers came or how much the till took. */
  measure: "customers" | "sales";
  before: number;
  after: number;
  /** Full weeks compared on each side. */
  weeks: number;
  checkedAt: string;
}

/** What we believe about price sensitivity before a shop has any evidence of its own. */
export const FIRST_BELIEF: Belief = { mean: TYPICAL_PRICE_SENSITIVITY, spread: TYPICAL_PRICE_SENSITIVITY * DEFAULT_SPREAD.price };
/** A better-known shop gets narrower predictions. */
export const spreadFor = (b: Belief | null | undefined): Spread => (b ? { ...DEFAULT_SPREAD, price: Math.max(0.12, b.spread / b.mean) } : DEFAULT_SPREAD);

/** Average price after the change compared with before, weighted by what sells. */
export function priceRatio(b: Business, changes: Change[]): number {
  const total = b.products.reduce((s, p) => s + p.share, 0);
  return b.products.reduce((s, p) => {
    let price = p.price;
    for (const c of changes) {
      if (c.type === "price" && (c.product === "all" || c.product === p.id)) price *= 1 + c.percent / 100;
      if (c.type === "priceTo" && c.product === p.id) price = c.price;
    }
    return s + (p.share * price) / p.price;
  }, 0) / total;
}

/** How much trade moves by itself between two stretches of weeks, including the season. */
export function naturalNoise(b: Business, weeks: number): number {
  const days = b.open.filter(Boolean).length * Math.max(1, weeks);
  return Math.hypot(BURSTINESS * Math.sqrt(2 / days), 0.06);
}

export interface Check {
  /** Change in percent. */
  predicted: { low: number; likely: number; high: number };
  /** The predicted range widened by ordinary ups and downs. This is what reality is compared with. */
  expected: { low: number; high: number };
  actual: number;
  inside: boolean;
  /** Share of the move that could just be ordinary ups and downs, in percent. */
  noise: number;
  belief: Belief | null;
  text: string;
}

/** Compares a prediction with what happened, and learns from it when the decision was about prices alone. */
export function checkReality(b: Business, changes: Change[], o: Outcome, a: Actual, belief: Belief | null): Check {
  const base = a.measure === "customers" ? o.before.served : o.before.revenue;
  const range = a.measure === "customers" ? o.servedChange : o.revenueChange;
  const pct = (n: number) => (n / Math.max(1e-9, base)) * 100;
  const predicted = { low: pct(range.low), likely: pct(range.likely), high: pct(range.high) };
  const actual = (a.after / a.before - 1) * 100;
  const noise = naturalNoise(b, a.weeks);
  // The range covers what the decision does. Real trade also moves by itself, so both sources are combined.
  // Predicted ranges run from the 10th to the 90th percentile, which is 1.28 standard deviations each way.
  const slack = noise * 100;
  const expected = {
    low: predicted.likely - Math.hypot(predicted.likely - predicted.low, 1.2816 * slack),
    high: predicted.likely + Math.hypot(predicted.high - predicted.likely, 1.2816 * slack),
  };
  const inside = actual >= expected.low && actual <= expected.high;

  const ratio = priceRatio(b, changes);
  const onlyPrices = changes.length > 0 && changes.every((c) => c.type === "price" || c.type === "priceTo");
  let learned: Belief | null = null;
  if (onlyPrices && Math.abs(ratio - 1) >= 0.02) {
    const customers = (a.after / a.before) / (a.measure === "sales" ? ratio : 1);
    learned = learnPriceSensitivity(belief ?? FIRST_BELIEF, ratio, customers, noise);
  }
  const was = (belief ?? FIRST_BELIEF).mean;
  const moved = learned ? learned.mean / was - 1 : 0;
  const text = !onlyPrices ? "Foreshop learns from price decisions. This one is kept as part of your track record."
    : !learned ? "The price change was too small to learn from."
    : Math.abs(moved) < 0.04 ? "Your customers reacted about as expected, so future price tests will be a little more certain."
    : moved > 0 ? "Your customers care more about price than Foreshop assumed. Future tests now expect a stronger reaction."
    : "Your customers care less about price than Foreshop assumed. Future tests now expect a milder reaction.";
  return { predicted, expected, actual, inside, noise: slack, belief: learned, text };
}
