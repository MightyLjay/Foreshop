import type { Change, Outcome, WeekNumbers } from "@/engine";
import { money, price } from "./money";

/**
 * The number of customers at which a change neither makes nor loses money. It comes from what one
 * customer is worth in each shop, so it does not depend on how many the test expects to come. That
 * makes it the one figure an owner can check against real life.
 */
export interface BreakEven {
  /** Customers a week needed, compared with today. Negative when the shop can afford to lose some. */
  needed: number;
  /** What the test expects, and the middle 80% of its futures. */
  expected: number;
  low: number;
  high: number;
  today: number;
  /** What was paid once. The break-even point then earns it back within a year. */
  once: number;
}

/** Costs that are already paid for, however many people come. Results saved before this was measured do not have it. */
const prepaid = (w: WeekNumbers) => w.prepaid ?? 0;
/** What one average customer adds to the profit: what they spend, minus the goods that had to be bought or made for them. */
export const worthOf = (w: WeekNumbers) => (w.served > 0 ? (w.revenue - w.goodsCost + prepaid(w)) / w.served : 0);

const SAME_CUSTOMER = new Set<Change["type"]>(["visitors", "spend", "wage", "rent"]);

export function breakEven(o: Outcome): BreakEven | null {
  const { before: x, after: y, servedChange: s } = o;
  const { changes } = o.scenario;
  // Delivery fees rise with every order, so there is no single number of customers to reach. See `deliveryText`.
  if (x.served < 1 || y.served < 1 || changes.some((c) => c.type === "delivery")) return null;
  // An ad, a new rent or better pay leaves what one customer is worth alone. Measuring it again in a busier shop
  // would only add noise, which counts for every customer of the week.
  const alike = changes.every((c) => SAME_CUSTOMER.has(c.type));
  // These stay the same however many people come: wages, rent, bills, and everything prepared in advance, sold or not.
  const steady = (w: typeof x) => w.wages + w.fixed + (alike ? 0 : w.wasteCost + prepaid(w));
  const once = isBet(changes) ? 0 : paidOnce(changes);
  const extra = steady(y) - steady(x) + once / 52;
  const each = worthOf(alike ? x : y);
  // When every sale loses money, no number of customers can make up for it.
  if (each <= 0) return null;
  return {
    needed: (x.served * worthOf(x) + extra) / each - x.served,
    expected: s.likely,
    low: s.low,
    high: s.high,
    today: x.served,
    once,
  };
}

const people = (n: number, how = "") =>
  `${Math.round(Math.abs(n)).toLocaleString("en-US")} ${how}customer${Math.round(Math.abs(n)) === 1 ? "" : "s"}`;
const share = (n: number, of: number) => {
  const p = (Math.abs(n) / of) * 100;
  return `${p < 1 ? p.toFixed(1) : Math.round(p)}%`;
};

/** Decisions about costs change nothing for customers, and some changes are not decisions at all. */
const COSTS = new Set<Change["type"]>(["wage", "rent", "unitCost", "spend"]);
export const onlyCosts = (changes: Change[]) => changes.length > 0 && changes.every((c) => COSTS.has(c.type));
/** A new rival or bad weather is not something to weigh up, so it has no break-even point. */
export const isDecision = (changes: Change[]) =>
  changes.some((c) => c.type !== "rival" && (c.type !== "visitors" || c.because === "ads"));

/** The break-even point in one or two sentences. */
export function breakEvenText(e: BreakEven, changes: Change[] = []): string {
  const needed = Math.round(e.needed),
    expected = Math.round(e.expected);
  const guess =
    expected === 0
      ? "The test expects about as many as today."
      : `The test expects ${people(expected, expected > 0 ? "more " : "fewer ")}.`;
  if (onlyCosts(changes) && needed > 0)
    return `To cover it you would need about ${people(needed, "more ")} a week, which is ${share(needed, e.today)} more than today.`;
  if (onlyCosts(changes)) return `You could lose about ${people(needed)} a week and still be no worse off.`;
  const pays = e.once ? "It earns its price back within a year" : "It pays";
  if (needed === 0) return `${pays} as long as you keep the customers you have. ${guess}`;
  if (needed < 0)
    return `${pays} as long as you lose fewer than ${people(needed)} a week, which is ${share(needed, e.today)} of them. ${guess}`;
  return `${pays} only with at least ${people(needed, "more ")} a week, which is ${share(needed, e.today)} more than today. ${guess}`;
}

/**
 * What has to be true for delivery to pay. An order from somebody new earns a little, and an order from
 * somebody who would have walked in only costs the fee, so what counts is how many are new.
 */
export function deliveryText(o: Outcome, changes: Change[], currency: string): string | null {
  const [c] = changes;
  if (changes.length !== 1 || c?.type !== "delivery" || o.before.served < 1) return null;
  const order = o.before.revenue / o.before.served,
    fee = (order * c.fee) / 100,
    worth = worthOf(o.before);
  if (fee >= worth)
    return `An average order of ${price(order, currency)} would lose money after the ${c.fee}% fee, so delivery cannot pay at these prices.`;
  return `An average order of ${price(order, currency)} earns you ${price(worth - fee, currency)} after the ${c.fee}% fee. An order from somebody who would have walked in anyway only costs you the fee. So it pays as long as more than ${Math.ceil((fee / worth) * 100)}% of the orders come from new people.`;
}

/** What is paid once, such as a new machine. */
export const paidOnce = (changes: Change[]) =>
  changes.reduce((s, c) => s + (c.type === "spend" && c.per === "once" ? c.amount : 0), 0);

export function paybackText(o: Outcome, changes: Change[], currency: string): string | null {
  const once = paidOnce(changes),
    { likely, low } = o.profitChange;
  if (!once || isBet(changes)) return null;
  if (likely <= 0)
    return `The ${price(once, currency)} would never be earned back, because the change does not raise profit.`;
  const weeks = (a: number) => {
    const w = Math.max(1, Math.ceil(once / a));
    return w > 260
      ? "more than five years"
      : w > 104
        ? `${Math.round(w / 52)} years`
        : `${w} week${w === 1 ? "" : "s"}`;
  };
  return `At about ${money(likely, currency)} more a week, it takes ${weeks(likely)} to earn back the ${price(once, currency)}${low > 0 && weeks(low) !== weeks(likely) ? `, or ${weeks(low)} if things go less well` : ""}.`;
}

/** True when the owner pays for something whose effect nobody can predict, such as an ad. */
export const isBet = (changes: Change[]) => changes.length > 0 && changes.every((c) => c.type === "spend");
/** Customers a one-off payment has to bring in all, before it has earned itself back. */
export function onceOver(o: Outcome, changes: Change[]): number | null {
  const each = worthOf(o.after);
  return isBet(changes) && changes.every((c) => c.type === "spend" && c.per === "once") && each > 0
    ? Math.ceil(paidOnce(changes) / each)
    : null;
}
