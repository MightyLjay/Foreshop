import type { Business, Change, LeaveReason, Outcome } from "@/engine";
import { applyChanges, cautions } from "@/engine";
import { describeAll } from "./describe";
import { about, money } from "./money";

/**
 * Everything that may be said about a result. The template below and the language model both work
 * from this list, and nothing else. `numbers` is what the number check allows in the text.
 */
export interface Fact { id: string; text: string; weight: number }
export type Verdict = "gain" | "loss" | "unclear";
export interface Explanation { verdict: Verdict; headline: string; reasons: string[]; cautions: string[]; source: "model" | "template" }

/** A gain or loss is only called when most simulated futures agree on the direction. */
export function verdictOf(o: Outcome): Verdict {
  const { likely } = o.profitChange;
  if (likely > 0 && o.chanceBetter >= 0.7) return "gain";
  if (likely < 0 && o.chanceBetter <= 0.3) return "loss";
  return "unclear";
}
const certain = (o: Outcome) => o.profitChange.low > 0 || o.profitChange.high < 0 || o.chanceBetter >= 0.9 || o.chanceBetter <= 0.1;

export function headline(o: Outcome, currency: string): string {
  const v = verdictOf(o);
  const n = money(about(Math.abs(o.profitChange.likely)), currency);
  if (o.profitChange.low === 0 && o.profitChange.high === 0) return "No difference. This change does not affect the shop";
  if (v !== "unclear") return `${certain(o) ? "Likely" : "Probably"} about ${n} ${v === "gain" ? "more" : "less"} profit a week${certain(o) ? "" : ", but not certain"}`;
  return "Too close to call";
}

const LOST: Record<LeaveReason, [more: string, fewer: string]> = {
  price: ["more customers a week leave over the price", "fewer customers a week leave over the price"],
  queue: ["more customers a week give up on the queue", "fewer customers a week give up on the queue"],
  soldout: ["more customers a week leave because something sold out", "fewer customers a week leave because something sold out"],
  closed: ["more customers a week find the shop closed", "fewer customers a week find the shop closed"],
  missing: ["customers a week leave because their favourite is gone", "fewer customers a week leave because a favourite is gone"],
};

/** Why somebody who does not come today would come with this change. */
function newReason(b: Business, changes: Change[]): string {
  const after = applyChanges(b, changes).products;
  const added = after.filter((p) => p.isNew);
  const cheaper = b.products.some((p) => after.some((q) => q.id === p.id && q.price < p.price));
  const what = added.length === 1 ? `the ${added[0]!.name.toLowerCase()}` : "the new products";
  return !added.length ? "the lower prices" : cheaper ? `${what} or the lower prices` : what;
}

/** Measured differences between the two shops, biggest effect on money first. */
export function facts(o: Outcome, b: Business, changes: Change[] = []): Fact[] {
  const { before: x, after: y } = o;
  const c = b.currency;
  const perCustomer = x.served > 0 ? (x.revenue - x.goodsCost) / x.served : 0;
  const list: Fact[] = [];
  const add = (id: string, weight: number, text: string) => { if (Math.abs(weight) >= 1) list.push({ id, weight: Math.abs(weight), text }); };

  const served = Math.round(y.served - x.served);
  if (served !== 0) add("served", served * perCustomer, `${Math.abs(served)} ${served > 0 ? "more" : "fewer"} customers served a week`);
  const spend = (y.served ? y.revenue / y.served : 0) - (x.served ? x.revenue / x.served : 0);
  if (Math.abs(spend) >= Math.max(0.05, (x.revenue / Math.max(1, x.served)) * 0.01)) add("spend", spend * y.served, `Each customer spends ${money(Math.abs(spend), c)} ${spend > 0 ? "more" : "less"} on average`);
  for (const r of ["price", "queue", "soldout", "closed", "missing"] as const) {
    const d = Math.round(y.lost[r] - x.lost[r]);
    if (d !== 0) add(`lost-${r}`, d * perCustomer * 0.9, `${Math.abs(d)} ${LOST[r][d > 0 ? 0 : 1]}`);
  }
  if (Math.round(y.gained) > 0) add("gained", y.gained * perCustomer, `${Math.round(y.gained)} new customers a week come for ${newReason(b, changes)}`);
  const wages = y.wages - x.wages;
  if (Math.abs(wages) >= 1) add("wages", wages, `Wages go ${wages > 0 ? "up" : "down"} by ${money(Math.abs(wages), c)} a week`);
  const waste = y.wasteCost - x.wasteCost;
  if (Math.abs(waste) >= 2) add("waste", waste, `Unsold stock costs ${money(about(Math.abs(waste)), c)} ${waste > 0 ? "more" : "less"} a week`);
  const wait = y.waitMinutes - x.waitMinutes;
  if (Math.abs(wait) >= 0.15) add("wait", Math.abs(wait) * 30, `The average wait goes from ${x.waitMinutes.toFixed(1)} to ${y.waitMinutes.toFixed(1)} minutes`);
  return list.sort((m, n) => n.weight - m.weight);
}

export function explain(o: Outcome, b: Business, changes: Change[]): Explanation {
  const verdict = verdictOf(o);
  const reasons = facts(o, b, changes).slice(0, 4).map((f) => `${f.text}.`);
  if (!certain(o) && reasons.length) {
    reasons.unshift(`It could cost ${money(about(Math.abs(Math.min(0, o.profitChange.low))), b.currency)} or earn ${money(about(Math.max(0, o.profitChange.high)), b.currency)} a week, so test it in a small way first.`);
  }
  return { verdict, headline: headline(o, b.currency), reasons, cautions: cautions(b, changes), source: "template" };
}

/** What the language model is given. No customer data, no account details, only results. */
export function brief(o: Outcome, b: Business, changes: Change[]) {
  return {
    business: b.kind, decision: describeAll(b, changes), headline: headline(o, b.currency),
    profitRange: [o.profitChange.low, o.profitChange.likely, o.profitChange.high].map((n) => money(about(n), b.currency, true)),
    betterIn: `${Math.round(o.chanceBetter * o.futures)} of ${o.futures} simulated futures`,
    facts: facts(o, b, changes).map((f) => f.text), cautions: cautions(b, changes),
  };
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
