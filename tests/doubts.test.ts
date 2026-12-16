import { describe, expect, it } from "vitest";
import { simulate } from "@/engine";
import { doubtAboutResult, doubtsAboutShop, type Usual } from "@/insight/doubts";
import { changeCurrency, draftFrom, toBusiness, type Draft } from "@/insight/draft";
import { kindOf, KINDS } from "@/insight/kinds";

const usual: Usual = {
  customers: 1000,
  sales: 8000,
  openDays: 7,
  change: { customers: 0.95, sales: 1.04 },
  weeksSaved: 6,
};
const people = (before: number, after: number, weeks = 4, u = usual) =>
  doubtAboutResult({ measure: "customers", before, after, weeks }, u, "$");
const takings = (before: number, after: number) =>
  doubtAboutResult({ measure: "sales", before, after, weeks: 4 }, usual, "$");

describe("numbers from real life that look like slips", () => {
  it("lets ordinary results through, good or bad", () => {
    for (const [before, after] of [
      [1000, 950],
      [700, 690],
      [1500, 1700],
      [1000, 640],
      [1000, 1500],
      [480, 500],
      [2200, 2000],
    ] as const)
      expect(people(before, after), `${before} to ${after}`).toBeNull();
    expect(takings(8200, 8600)).toBeNull();
    expect(takings(5000, 4100)).toBeNull();
  });
  it("notices both numbers being for the wrong stretch of time", () => {
    expect(people(4300, 4100)).toMatch(/whole month/);
    expect(people(145, 140)).toMatch(/single day/);
    expect(takings(34_500, 36_000)).toMatch(/whole month.*\$8,000 in sales/);
  });
  it("notices one number being for another stretch of time", () => {
    expect(people(1000, 4200)).toMatch(/one number looks like a month/i);
    expect(people(4300, 980)).toMatch(/one number looks like a month/i);
  });
  it("notices a zero too many or too few", () => {
    expect(people(1000, 9500)).toMatch(/10 times the other/);
    expect(people(1000, 95)).toMatch(/10 times the other/);
    expect(people(10_000, 9500)).toMatch(/10 times more than usual/);
    expect(takings(820, 850)).toMatch(/10 times less than usual/);
    expect(people(100_000, 95_000)).toMatch(/100 times more/);
  });
  it("notices money typed as customers, and the other way round", () => {
    expect(people(8100, 8300)).toMatch(/money taken, not customers/);
    expect(takings(1000, 960)).toMatch(/numbers of customers, not money/);
  });
  it("asks about very large changes, unless the change was expected to be large", () => {
    expect(people(1000, 2000)).toMatch(/change of \+100%/);
    expect(people(1000, 400)).toMatch(/change of −60%/);
    const doubling = { ...usual, change: { customers: 2.1, sales: 2 } };
    expect(people(1000, 2000, 4, doubling)).toBeNull();
  });
  it("asks when more weeks are compared than have passed", () => {
    expect(people(1000, 950, 4, { ...usual, weeksSaved: 0 })).toMatch(/less than a week ago.*4 full weeks/);
    expect(people(1000, 950, 4, { ...usual, weeksSaved: 3 })).toBeNull();
  });
});

const week = (d: Draft) => simulate(toBusiness(d), { title: "", changes: [] }, { futures: 20 }).before;
const doubts = (d: Draft) => doubtsAboutShop(d, week(d));

describe("numbers of a shop that look like slips", () => {
  it.each(KINDS.flatMap((k) => ["$", "£", "₱", "₹", "¥"].map((c) => [k.label, c, k] as const)))(
    "has nothing to ask about a ready-made %s in %s",
    (_, currency, k) => {
      expect(doubts(draftFrom(k, currency))).toEqual([]);
    },
  );
  const cafe = draftFrom(kindOf("cafe"), "₱");
  const coffee = (change: Partial<Draft["products"][number]>): Draft => ({
    ...cafe,
    products: cafe.products.map((p, i) => (i ? p : { ...p, ...change })),
  });
  it("asks about a misplaced decimal point", () => {
    const { name, price } = cafe.products[0]!;
    expect(doubts(coffee({ price: price * 10 })).join()).toContain(`${name} at ₱`);
    expect(doubts(coffee({ price: price / 10, unitCost: 1 })).join()).toMatch(/far below/);
    expect(doubts(coffee({ price: price * 1.8 }))).toEqual([]);
  });
  it("asks about something sold for less than it costs", () => {
    expect(doubts(coffee({ unitCost: 500 })).join()).toMatch(/costs you ₱500 .* earns nothing/);
  });
  it("asks about a day's pay typed as an hour's", () => {
    expect(doubts({ ...cafe, staff: { ...cafe.staff, wagePerHour: 645 } }).join()).toMatch(/a day's pay/);
    expect(doubts({ ...cafe, staff: { ...cafe.staff, wagePerHour: 0 } })).toEqual([]);
  });
  it("asks about a month's bills typed as a week's", () => {
    const found = doubts({ ...cafe, rentPerWeek: week(cafe).revenue * 0.9 });
    expect(found.join()).toMatch(/most of what you sell.*for a month, enter about ₱/);
  });
  it("asks about staff who could not serve everybody", () => {
    expect(doubts({ ...cafe, customersPerDay: 900, staff: { ...cafe.staff, count: 1 } })[0]).toMatch(/can be served/);
  });
  it("believes prices that came from real sales", () => {
    const d = changeCurrency(coffee({ price: 4000 }), "₱");
    const measured = { days: 60, sales: 900, from: "", to: "", perDay: [9, 9, 9, 9, 9, 9, 9], drift: 0.1 };
    expect(doubtsAboutShop({ ...d, measured }, null).join()).not.toMatch(/decimal/);
  });
});
