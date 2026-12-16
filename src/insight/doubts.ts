import type { WeekNumbers } from "@/engine";
import { CURRENCIES, type Draft } from "./draft";
import { kindOf } from "./kinds";
import { about, money, price } from "./money";
import type { Actual } from "./reality";

/**
 * Numbers that are more often a slip of the keyboard than the truth: a month typed as a week, a missing zero,
 * a day's pay typed as an hour's. They are pointed out, never refused, because only the owner knows.
 */

const WEEKS_A_MONTH = 52 / 12;
/** Whether a ratio is about this big, give or take. `room` 1.25 allows a quarter more or a fifth less. */
const near = (ratio: number, target: number, room: number) => ratio > target / room && ratio < target * room;
/** The power of ten a ratio is close to: 1 for ten times too much, −1 for a tenth. 0 when it is neither. */
const zeros = (ratio: number, room = 1.35) => {
  const k = Math.round(Math.log10(ratio));
  return near(ratio, 10 ** k, room) ? k : 0;
};

/** What Foreshop thinks a normal week at this shop looks like, to compare the owner's numbers with. */
export interface Usual {
  customers: number;
  sales: number;
  openDays: number;
  /** The predicted number after the change, divided by the one before. */
  change: Record<Actual["measure"], number>;
  /** Whole weeks since the decision was saved. */
  weeksSaved: number;
}

/** A question about numbers that look wrong, or null when they look fine. */
export function doubtAboutResult(a: Omit<Actual, "checkedAt">, usual: Usual, currency: string): string | null {
  const say = (n: number, m = a.measure) =>
    m === "sales" ? `${money(about(n), currency)} in sales` : `${about(n).toLocaleString("en-US")} customers`;
  const other = a.measure === "sales" ? "customers" : "sales";
  const base = usual[a.measure];
  if (base > 0 && a.before > 0 && a.after > 0) {
    const before = a.before / base,
      after = a.after / base,
      jump = a.after / a.before;
    const both = (target: number, room = 1.25) => near(before, target, room) && near(after, target, room * 1.4);
    const expects = `Foreshop expects about ${say(base)} in a normal week here.`;

    const k = zeros(before);
    const far = (ratio: number) => Math.abs(Math.log(ratio));
    // Where people spend about 10 each, sales also look like customers with a zero too many. The closer match wins.
    const mixedUp = near(a.before / usual[other], 1, 1.35) && near(a.after / usual[other], 1, 1.9);
    if (mixedUp && !near(before, 1, 2) && !(k && far(before / 10 ** k) < far(a.before / usual[other])))
      return a.measure === "customers"
        ? `These look like money taken, not customers. ${expects}`
        : `These look like numbers of customers, not money taken. ${expects}`;
    if (both(WEEKS_A_MONTH)) return `These look like a whole month. ${expects} Enter the average for one week.`;
    if (both(1 / usual.openDays) && usual.openDays > 2)
      return `These look like a single day. ${expects} Enter the total for a whole week.`;

    // The two numbers against each other, allowing for what the change was expected to do.
    const surprise = jump / usual.change[a.measure];
    if (zeros(surprise))
      return `One number is about ${10 ** Math.abs(zeros(surprise))} times the other. Check that neither has a zero too many or too few.`;
    if (near(surprise, WEEKS_A_MONTH, 1.2) || near(surprise, 1 / WEEKS_A_MONTH, 1.2))
      return "One number looks like a month and the other like a week. Enter the average for one week in both.";
    if (surprise > 1.8 || surprise < 0.5)
      return `That is a change of ${jump > 1 ? "+" : "−"}${Math.abs(Math.round((jump - 1) * 100))}%. Check that both numbers are for one week.`;

    if (k)
      return `Both numbers are about ${10 ** Math.abs(k)} times ${k > 0 ? "more" : "less"} than usual. ${expects} Check the number of zeros.`;
    if (before > 3 || before < 1 / 3)
      return `${expects} You entered ${say(a.before)}. If yours is right, correct the shop's own numbers too, so its predictions fit.`;
  }
  if (a.weeks > usual.weeksSaved + 1)
    return `You saved this decision ${usual.weeksSaved < 1 ? "less than a week" : usual.weeksSaved === 1 ? "a week" : `${usual.weeksSaved} weeks`} ago. Check that ${a.weeks} full weeks have passed since the change.`;
  return null;
}

/** Everything in a shop's numbers that looks like a slip, most harmful first. */
export function doubtsAboutShop(d: Draft, week: WeekNumbers | null): string[] {
  const out: string[] = [];
  const c = CURRENCIES[d.currency];
  const kind = kindOf(d.kind);
  const number = (n: number) => Math.round(n).toLocaleString("en-US");

  // The customers entered are the owner's own count. If the staff entered could not have served them, one of the two is off.
  const days = d.open.filter(Boolean).length;
  const perDay = week && days ? week.served / days : null;
  if (perDay !== null && perDay < d.customersPerDay * 0.85)
    out.push(
      `With ${d.staff.count} on shift, only about ${number(perDay)} of your ${number(d.customersPerDay)} customers a day can be served. Check the staff, opening hours and serving times.`,
    );

  for (const p of d.products)
    if (p.unitCost > 0 && p.unitCost >= p.price)
      out.push(
        `${p.name} costs you ${price(p.unitCost, d.currency)} and sells for ${price(p.price, d.currency)}, so it earns nothing. Check both.`,
      );

  // Prices read from a till are real. Only typed ones are compared with what such a shop usually asks.
  if (c && (!d.measured || d.measured.guessedPrices)) {
    const usual = kind.products.map(([name, at]) => ({ name: name.toLowerCase(), at: at * c.scale }));
    const low = Math.min(...usual.map((u) => u.at)),
      high = Math.max(...usual.map((u) => u.at));
    for (const p of d.products) {
      const same = usual.find((u) => u.name === p.name.trim().toLowerCase())?.at;
      const [from, to] = same ? [same / 6, same * 6] : [low / 8, high * 8];
      if (p.price >= from && p.price <= to) continue;
      out.push(
        `${p.name} at ${price(p.price, d.currency)} is far ${p.price > to ? "above" : "below"} what ${/^[aeiou]/i.test(kind.label) ? "an" : "a"} ${kind.label.toLowerCase()} usually asks. Check the decimal point.`,
      );
    }
  }

  if (c && d.staff.wagePerHour > 0) {
    const typical = kind.staff[1] * c.wage,
      ratio = d.staff.wagePerHour / typical;
    const pay = `Pay of ${price(d.staff.wagePerHour, d.currency)} an hour`;
    if (ratio > 4.5)
      out.push(`${pay} is more like a ${ratio > 25 ? "week's or month's" : "day's"} pay. Enter the pay for one hour.`);
    else if (ratio < 1 / 6) out.push(`${pay} is very low. Check the decimal point.`);
  }

  if (week && week.revenue > 0 && d.rentPerWeek > week.revenue * 0.65)
    out.push(
      `Bills of ${money(d.rentPerWeek, d.currency)} a week would take ${d.rentPerWeek >= week.revenue ? "everything you sell" : "most of what you sell"}. If that is for a month, enter about ${money(about(d.rentPerWeek / WEEKS_A_MONTH), d.currency)}.`,
    );

  if (d.itemsPerVisit > Math.max(6, kind.items * 3))
    out.push(`Each customer buying ${number(d.itemsPerVisit)} items is a lot for this kind of shop. Check it.`);
  return out;
}
