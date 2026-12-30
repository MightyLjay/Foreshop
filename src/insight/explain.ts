import type { Business, Change, Effect, LeaveReason, Outcome } from "@/engine";
import { applyChanges, LEAVE_REASONS } from "@/engine";
import { cautions } from "./cautions";
import { describeAll } from "./describe";
import { about, money, price } from "./money";
import { answerText, UNTIL } from "./rival";
import { breakEven, breakEvenText, deliveryText, isBet, isDecision, onceOver, paybackText, worthOf } from "./worth";

/**
 * Everything that may be said about a result. The template below and the language model both work
 * from this list, and nothing else. `numbers` is what the number check allows in the text.
 */
export interface Fact {
  id: string;
  text: string;
  weight: number;
}
export type Verdict = "gain" | "loss" | "unclear";
export interface Explanation {
  verdict: Verdict;
  headline: string;
  reasons: string[];
  cautions: string[];
  source: "model" | "template";
  /** How many of the reasons are about what is at stake. They always keep our own wording. */ lead?: number;
}

/** A gain or loss is only called when most simulated futures agree on the direction. */
export function verdictOf(o: Outcome, effect: Effect = o): Verdict {
  const { likely } = effect.profitChange;
  // What an ad brings cannot be known in advance, so its cost alone is not a verdict.
  if (isBet(o.scenario.changes) || tiny(o, effect)) return "unclear";
  if (likely > 0 && effect.chanceBetter >= 0.7) return "gain";
  if (likely < 0 && effect.chanceBetter <= 0.3) return "loss";
  return "unclear";
}
/** Too small to matter: every likely result is within a third of a percent of weekly sales. */
export const tiny = (o: Outcome, effect: Effect = o) =>
  Math.max(Math.abs(effect.profitChange.low), Math.abs(effect.profitChange.high)) <=
  Math.max(1, o.before.revenue * 0.003);
const certain = (o: Outcome) =>
  o.profitChange.low > 0 || o.profitChange.high < 0 || o.chanceBetter >= 0.9 || o.chanceBetter <= 0.1;

export function headline(o: Outcome, currency: string): string {
  const v = verdictOf(o);
  const n = money(about(Math.abs(o.profitChange.likely)), currency);
  const total = onceOver(o, o.scenario.changes);
  if (total !== null)
    return `Pays for itself once it has brought ${total.toLocaleString("en-US")} more customer${total === 1 ? "" : "s"}`;
  if (isBet(o.scenario.changes)) {
    const needed = Math.max(1, Math.round(breakEven(o)?.needed ?? 0));
    return `Pays for itself with ${needed.toLocaleString("en-US")} more customer${needed === 1 ? "" : "s"} a week`;
  }
  const answer = o.rival?.answer;
  if (o.rival?.first && answer && answer !== "nothing") {
    const until = UNTIL[answer];
    if (verdictOf(o, o.rival.first) === "gain" && v !== "gain") return `Pays only until the rival ${until}`;
    if (v !== "unclear")
      return `${certain(o) ? "Likely" : "Probably"} about ${n} ${v === "gain" ? "more" : "less"} profit a week${v === "gain" ? ", even after" : " once"} the rival ${until}`;
    return `Too close to call once the rival ${until}`;
  }
  if (tiny(o))
    return o.profitChange.low === 0 && o.profitChange.high === 0
      ? "No difference. This change does not affect the shop"
      : "Almost no difference to profit";
  if (v !== "unclear")
    return `${certain(o) ? "Likely" : "Probably"} about ${n} ${v === "gain" ? "more" : "less"} profit a week${certain(o) ? "" : ", but not certain"}`;
  return "Too close to call";
}

const LOST: Record<LeaveReason, [more: string, fewer: string]> = {
  price: ["more customers a week leave over the price", "fewer customers a week leave over the price"],
  queue: ["more customers a week give up on the queue", "fewer customers a week give up on the queue"],
  soldout: [
    "more customers a week leave because something sold out",
    "fewer customers a week leave because something sold out",
  ],
  closed: ["more customers a week find the shop closed", "fewer customers a week find the shop closed"],
  missing: [
    "customers a week leave because their favourite is gone",
    "fewer customers a week leave because a favourite is gone",
  ],
  full: [
    "more customers a week leave because every seat is taken",
    "fewer customers a week leave because every seat is taken",
  ],
  away: ["fewer customers a week set out for the shop at all", "more customers a week set out for the shop"],
  rival: ["more customers a week go to the rival", "fewer customers a week go to the rival"],
};

/** Why somebody who does not come today would come with this change. */
function newReason(b: Business, changes: Change[]): string {
  const changed = applyChanges(b, changes),
    after = changed.products;
  const added = after.filter((p) => p.isNew);
  const cheaper = b.products.some((p) => after.some((q) => q.id === p.id && q.price < p.price));
  const what = added.length === 1 ? `the ${added[0]!.name.toLowerCase()}` : "the new products";
  if (!added.length && changed.delivery) return "delivery";
  if (!added.length && (changed.visitors?.change ?? 0) > 0)
    return changes.some((c) => c.type === "visitors" && c.because === "ads") ? "the ads" : "the first time";
  return !added.length ? "the lower prices" : cheaper ? `${what} or the lower prices` : what;
}

/** Measured differences between the two shops, biggest effect on money first. */
export function facts(o: Outcome, b: Business, changes: Change[] = []): Fact[] {
  const { before: x, after: y } = o;
  const c = b.currency;
  const perCustomer = x.served > 0 ? (x.revenue - x.goodsCost) / x.served : 0;
  const list: Fact[] = [];
  const add = (id: string, weight: number, text: string) => {
    if (Math.abs(weight) >= 1) list.push({ id, weight: Math.abs(weight), text });
  };

  const served = Math.round(y.served - x.served);
  if (served !== 0)
    add("served", served * perCustomer, `${Math.abs(served)} ${served > 0 ? "more" : "fewer"} customers served a week`);
  const spend = (y.served ? y.revenue / y.served : 0) - (x.served ? x.revenue / x.served : 0);
  if (Math.abs(spend) >= Math.max(0.05, (x.revenue / Math.max(1, x.served)) * 0.01))
    add(
      "spend",
      spend * y.served,
      `Each customer spends ${money(Math.abs(spend), c)} ${spend > 0 ? "more" : "less"} on average`,
    );
  for (const r of LEAVE_REASONS) {
    const d = Math.round((y.lost[r] ?? 0) - (x.lost[r] ?? 0));
    if (d !== 0) add(`lost-${r}`, d * perCustomer * 0.9, `${Math.abs(d)} ${LOST[r][d > 0 ? 0 : 1]}`);
  }
  if (Math.round(y.gained) > 0)
    add(
      "gained",
      y.gained * perCustomer,
      `${Math.round(y.gained)} new customers a week come for ${newReason(b, changes)}`,
    );
  const won = Math.round((y.won ?? 0) - (x.won ?? 0));
  if (won !== 0)
    add(
      "won",
      won * perCustomer,
      `${Math.abs(won)} ${won > 0 ? "more" : "fewer"} customers a week come over from the rival`,
    );
  const wages = y.wages - x.wages;
  if (Math.abs(wages) >= 1)
    add("wages", wages, `Wages go ${wages > 0 ? "up" : "down"} by ${money(Math.abs(wages), c)} a week`);
  const moved = Math.round((y.moved ?? 0) - (x.moved ?? 0));
  if (moved > 0) add("moved", moved * perCustomer, `${moved} customers a week come at another time instead`);
  const bills = y.fixed - x.fixed;
  if (Math.abs(bills) >= 1)
    add("bills", bills, `Rent, bills and fees go ${bills > 0 ? "up" : "down"} by ${money(Math.abs(bills), c)} a week`);
  const goods = (y.served ? y.goodsCost / y.served : 0) - (x.served ? x.goodsCost / x.served : 0);
  if (Math.abs(goods) >= 0.02 && changes.some((z) => z.type === "unitCost" || (z.type === "offer" && z.twoForOne)))
    add(
      "goods",
      goods * y.served,
      `The goods for each customer cost ${money(Math.abs(goods), c)} ${goods > 0 ? "more" : "less"}`,
    );
  const waste = y.wasteCost - x.wasteCost;
  if (Math.abs(waste) >= 2)
    add("waste", waste, `Unsold stock costs ${money(about(Math.abs(waste)), c)} ${waste > 0 ? "more" : "less"} a week`);
  const wait = y.waitMinutes - x.waitMinutes;
  if (Math.abs(wait) >= 0.15)
    add(
      "wait",
      Math.abs(wait) * 30,
      `The average wait goes from ${x.waitMinutes.toFixed(1)} to ${y.waitMinutes.toFixed(1)} minutes`,
    );
  return list.sort((m, n) => n.weight - m.weight);
}

export function explain(o: Outcome, b: Business, changes: Change[]): Explanation {
  const verdict = verdictOf(o);
  const reasons = facts(o, b, changes)
    .slice(0, 4)
    .map((f) => `${f.text}.`);
  const payback = paybackText(o, changes, b.currency);
  let lead = 0;
  if (payback) {
    reasons.unshift(payback);
    lead++;
  }
  if (!certain(o) && reasons.length && !isBet(changes) && !tiny(o)) {
    reasons.unshift(
      `It could cost ${money(about(Math.abs(Math.min(0, o.profitChange.low))), b.currency)} or earn ${money(about(Math.max(0, o.profitChange.high)), b.currency)} a week${isDecision(changes) ? ", so test it in a small way first" : ""}.`,
    );
    lead++;
  }
  const answer = answerText(o, b.currency);
  if (answer) {
    reasons.unshift(answer);
    lead++;
  }
  const seats = applyChanges(b, changes).seats;
  if (seats > b.seats && b.seats > 0 && o.before.lost.full < 1) {
    reasons.unshift("Almost nobody leaves today because every seat is taken, so more seats bring almost nobody in.");
    lead++;
  }
  return {
    verdict,
    headline: headline(o, b.currency),
    reasons,
    cautions: cautions(b, changes),
    source: "template",
    lead,
  };
}

/** What the language model is given. No customer data, no account details, only results. */
export function brief(o: Outcome, b: Business, changes: Change[]) {
  return {
    business: b.kind,
    decision: describeAll(b, changes),
    headline: headline(o, b.currency),
    profitRange: [o.profitChange.low, o.profitChange.likely, o.profitChange.high].map((n) =>
      money(about(n), b.currency, true),
    ),
    betterIn: `${Math.round(o.chanceBetter * o.futures)} of ${o.futures} simulated futures`,
    facts: facts(o, b, changes).map((f) => f.text),
    breakEven: breakEvenOf(o, changes, b.currency),
    cautions: cautions(b, changes),
  };
}

/** The sentence for the result, or null when there is nothing to weigh up. */
export function breakEvenOf(o: Outcome, changes: Change[], currency: string): string | null {
  // With a rival the question is what it answers, and how many customers come depends on that.
  if (o.rival) return null;
  const total = onceOver(o, changes);
  if (total !== null)
    return `An average customer adds ${price(worthOf(o.after), currency)} to your profit. So this has to bring about ${total.toLocaleString("en-US")} people who would not have come otherwise, in total.`;
  const delivered = deliveryText(o, changes, currency);
  if (delivered) return delivered;
  const e = isDecision(changes) && !tiny(o) ? breakEven(o) : null;
  return e ? breakEvenText(e, changes) : null;
}

const numbersIn = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));

/**
 * The number check. A model's text is shown only when every number in it also appears in the
 * facts it was given. One invented figure and the template is used instead.
 */
export function inventedNumbers(text: string, given: unknown): number[] {
  const allowed = new Set(numbersIn(JSON.stringify(given)));
  return numbersIn(text).filter((n) => !allowed.has(n));
}

/** Amounts hidden in words. "One" is left out, because "no one" and "one more" are harmless. */
const IN_WORDS =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|half|halves|thirds?|quarters?|fifths?|tenths?|double[sd]?|triple[sd]?|twice|majority|most of)\b/gi;
const UP = /\b(?:more|rises?|rising|up|gain\w*|higher|increas\w*|grow\w*|climb\w*|longer|extra)\b/i;
const DOWN = /\b(?:fewer|less|drop\w*|falls?|falling|lower\w*|down|decreas\w*|reduc\w*|shrink\w*|shorter)\b/i;

/**
 * Checks one sentence against the one fact it says it is based on: the same numbers, no amounts
 * spelled out as words, and not the opposite direction. "84 more leave" must never become "84 fewer".
 */
export function matchesFact(text: string, fact: string): boolean {
  if (inventedNumbers(text, fact).length) return false;
  const words = new Set((fact.match(IN_WORDS) ?? []).map((w) => w.toLowerCase()));
  if ((text.match(IN_WORDS) ?? []).some((w) => !words.has(w.toLowerCase()))) return false;
  const only = (t: string) => (UP.test(t) === DOWN.test(t) ? null : UP.test(t) ? "up" : "down");
  const said = only(text),
    really = only(fact);
  return said === null || really === null || said === really;
}
