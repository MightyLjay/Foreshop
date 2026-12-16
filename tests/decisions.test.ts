import { describe, expect, it } from "vitest";
import { applyChanges, SAMPLES, simulate, staffOn, type Business, type Change } from "@/engine";
import {
  breakEven,
  breakEvenOf,
  breakEvenText,
  cautions,
  closesAt,
  describeAll,
  explain,
  facts,
  headline,
  leverChanges,
  leversAtRest,
  matchesFact,
  optionsFor,
  paybackText,
  quietStretch,
  verdictFor,
  worthOf,
  type Levers,
  type Option,
} from "@/insight";
import { LONGEST_QUESTION } from "@/ask/schema";

const cafe = SAMPLES.cafe!,
  salon = SAMPLES.salon!;
const run = (changes: Change[], b: Business = cafe, futures = 40) =>
  simulate(b, { title: "", changes }, { futures, weeks: 1 });

describe("a new product", () => {
  it("at a price nobody pays changes nothing, and never drives people away", () => {
    const r = run([{ type: "addProduct", name: "Diamond", price: 5000, unitCost: 2000 }]);
    expect(Math.abs(r.after.served - r.before.served)).toBeLessThan(1);
    expect(Math.abs(r.profitChange.likely)).toBeLessThan(r.before.revenue * 0.005);
  });
  it("sells less the dearer it is", () => {
    const gain = (price: number) => run([{ type: "addProduct", name: "Brownie", price, unitCost: 1 }]).after.served;
    expect(gain(3)).toBeGreaterThan(gain(12));
  });
});

describe("offers", () => {
  it("only change prices at their own time", () => {
    const always = run([{ type: "price", product: "all", percent: -20 }]),
      sometimes = run([{ type: "offer", product: "all", percent: -20, from: 14, to: 16 }]);
    expect(sometimes.after.served).toBeGreaterThan(sometimes.before.served);
    expect(sometimes.after.served).toBeLessThan(always.after.served);
  });
  it("for a group cost less than the same offer for everyone", () => {
    const group = run([{ type: "offer", product: "all", percent: -20, group: "students", share: 0.15 }]),
      all = run([{ type: "offer", product: "all", percent: -20 }]);
    const spend = (r: typeof group) => r.after.revenue / r.after.served;
    expect(spend(group)).toBeLessThan(spend({ ...group, after: group.before }));
    expect(spend(group)).toBeGreaterThan(spend(all));
  });
  it("two for one hands over twice the goods", () => {
    const r = run([{ type: "offer", product: "all", percent: -25, twoForOne: true }]);
    expect(r.after.goodsCost / r.after.served).toBeGreaterThan((r.before.goodsCost / r.before.served) * 1.2);
  });
});

describe("costs", () => {
  it("leave customers alone and move profit by exactly their amount", () => {
    const r = run([{ type: "rent", perWeek: 70 }]);
    expect(r.after.served).toBe(r.before.served);
    expect(r.profitChange.likely).toBeCloseTo(-70, 6);
  });
  it("higher pay costs its share of the hours worked", () => {
    const r = run([{ type: "wage", perHour: cafe.staff.wagePerHour * 1.1 }]);
    expect(r.after.wages).toBeCloseTo(r.before.wages * 1.1, 4);
  });
  it("a dearer supplier raises the cost of goods and nothing else", () => {
    const r = run([{ type: "unitCost", product: "all", percent: 10 }]);
    expect(r.after.goodsCost).toBeCloseTo(r.before.goodsCost * 1.1, 4);
    expect(r.after.revenue).toBeCloseTo(r.before.revenue, 6);
  });
});

describe("people", () => {
  it("staff can be changed on single days", () => {
    const b = applyChanges(cafe, [{ type: "staffOn", days: [6], count: 3 }]);
    expect([staffOn(b, 5), staffOn(b, 6)]).toEqual([2, 3]);
    expect(run([{ type: "staffOn", days: [6], count: 3 }]).after.wages).toBeCloseTo(run([]).before.wages + 14 * 9, 0);
  });
  it("a rival takes customers and a busy spell brings them", () => {
    const fewer = run([{ type: "visitors", percent: -15, because: "rival" }]),
      more = run([{ type: "visitors", percent: 15, because: "event" }]);
    expect(fewer.after.served / fewer.before.served).toBeLessThan(0.93);
    expect(more.after.served).toBeGreaterThan(more.before.served);
  });
  it("taking away every seat loses the people who wanted one, and more seats never lose anyone", () => {
    const none = run([{ type: "seats", count: 0 }]),
      many = run([{ type: "seats", count: 40 }]);
    expect(none.after.served).toBeLessThan(none.before.served);
    expect(many.after.served).toBeGreaterThanOrEqual(many.before.served);
  });
  it("seats mean nothing where nobody stays", () =>
    expect(run([{ type: "seats", count: 2 }], salon).profitChange.likely).toBe(0));
  it("faster service shortens the wait", () => {
    const r = run([{ type: "speed", percent: 30 }]);
    expect(r.after.waitMinutes).toBeLessThan(r.before.waitMinutes);
  });
  it("some customers of a closed day come on another", () => {
    const r = run([{ type: "close", days: [1] }]);
    expect(r.after.moved).toBeGreaterThan(0);
  });
  it("delivery brings orders and takes a fee", () => {
    const r = run([{ type: "delivery", orders: 10, fee: 30 }]);
    expect(r.after.served).toBeGreaterThan(r.before.served);
    expect(r.after.fixed).toBeGreaterThan(r.before.fixed);
  });
});

describe("the break-even point", () => {
  it("is close to where the simulation itself breaks even", () => {
    // Tests the same decision again with fewer customers, until it makes no difference any more.
    for (const changes of [
      [{ type: "price", product: "all", percent: 10 }],
      [{ type: "stock", product: "croissant", percent: 30 }],
      [{ type: "wage", perHour: 16 }],
    ] as Change[][]) {
      const r = run(changes),
        e = breakEven(r)!;
      const moved = (e.needed - (r.after.served - r.before.served)) / r.after.served;
      const there = run([...changes, { type: "visitors", percent: moved * 100, because: "other" }]);
      const missed = Math.abs(there.after.profit - r.before.profit);
      expect(missed, `${JSON.stringify(changes)} misses by ${missed}`).toBeLessThan(r.before.revenue * 0.015);
    }
  });
  it("does not depend on how many customers an ad is hoped to bring", () => {
    const at = (percent: number) =>
      breakEven(
        run([
          { type: "spend", amount: 100, per: "week", on: "ads" },
          { type: "visitors", percent, because: "ads" },
        ]),
      )!.needed;
    expect(at(10)).toBeCloseTo(at(20), 6);
    expect(at(10)).toBeCloseTo(100 / worthOf(run([]).before), 6);
  });
  it("counts the price of a machine", () => {
    const machine = (amount: number) => {
      const changes: Change[] = [
        { type: "spend", amount, per: "once", on: "a new machine" },
        { type: "speed", percent: 30 },
      ];
      return breakEvenOf(run(changes), changes, "$")!;
    };
    expect(machine(3000)).toMatch(/^It earns its price back within a year only with at least \d+ more customers/);
    expect(breakEven(run([{ type: "speed", percent: 30 }]))!.needed).toBeLessThan(5);
  });
  it("says what share of delivery orders has to be new", () => {
    const read = (orders: number, fee: number, b = cafe) => {
      const changes: Change[] = [{ type: "delivery", orders, fee }];
      return breakEvenOf(run(changes, b), changes, "$")!;
    };
    expect(read(10, 30)).toMatch(/more than \d+% of the orders come from new people/);
    expect(read(10, 30)).toBe(read(40, 30));
    const thin = {
      ...cafe,
      products: cafe.products.map((p) => ({ ...p, unitCost: p.price * 0.75, dailyStock: null })),
    };
    expect(read(10, 30, thin)).toMatch(/cannot pay at these prices/);
  });
  it("is the number of customers at which profit stays the same", () => {
    for (const changes of [
      [{ type: "price", product: "all", percent: 10 }],
      [{ type: "staff", count: 3 }],
      [{ type: "price", product: "all", percent: -10 }],
    ] as Change[][]) {
      const r = run(changes),
        e = breakEven(r)!;
      const { after: y, before: x } = r;
      const served = y.served + (e.needed - (y.served - x.served));
      const profit = served * worthOf(y) - y.wages - y.wasteCost - y.prepaid - y.fixed;
      expect(profit, JSON.stringify(changes)).toBeCloseTo(x.profit, 4);
    }
  });
  it("reads as a plain condition", () => {
    const e = { needed: -127.4, expected: -90, low: -200, high: -20, today: 1200, once: 0 };
    expect(breakEvenText(e, [{ type: "price", product: "all", percent: 10 }])).toBe(
      "It pays as long as you lose fewer than 127 customers a week, which is 11% of them. The test expects 90 fewer customers.",
    );
  });
  it("is all that is said about an ad, because nobody knows what it brings", () => {
    const changes: Change[] = [{ type: "spend", amount: 50, per: "week", on: "flyers" }],
      r = run(changes);
    expect(headline(r, "$")).toMatch(/^Pays for itself with \d+ more customers a week$/);
    expect(explain(r, cafe, changes).verdict).toBe("unclear");
  });
  it("an ad paid once needs its customers once", () => {
    const r = run([{ type: "spend", amount: 200, per: "once", on: "flyers" }]);
    expect(headline(r, "$")).toMatch(/^Pays for itself once it has brought \d+ more customers$/);
  });
  it("a machine has to earn its price back", () => {
    const changes: Change[] = [
        { type: "spend", amount: 3000, per: "once", on: "a new machine" },
        { type: "speed", percent: 40 },
      ],
      r = run(changes);
    expect(paybackText(r, changes, "$")).toMatch(/\$3,000/);
  });
});

describe("the fact check", () => {
  const fact = "195 fewer customers served a week";
  it("accepts the same fact in other words", () => {
    for (const t of [
      "You serve 195 fewer customers a week.",
      "The shop loses 195 customers every week because the queue is long.",
    ])
      expect(matchesFact(t, fact), t).toBe(true);
  });
  it("rejects another number, a number in words and the opposite direction", () => {
    for (const t of [
      "You serve 200 fewer customers.",
      "You serve about two hundred fewer customers.",
      "You serve 195 more customers.",
    ])
      expect(matchesFact(t, fact), t).toBe(false);
  });
});

describe("looking for the best choice", () => {
  const option = (label: string, low: number, likely: number, high: number, chance: number): Option => ({
    label,
    changes: [{ type: "staff", count: 3 }],
    result: { low, likely, high, chance },
  });
  it("never recommends a gain that could as easily be a loss", () => {
    const v = verdictFor([option("A", -500, 40, 600, 0.55)], "$");
    expect(v.pick).toBeNull();
    expect(v.text).toMatch(/No safe choice/);
  });
  it("prefers a sure gain to a bigger gamble and mentions both", () => {
    const v = verdictFor([option("Gamble", -800, 300, 1500, 0.6), option("Sure", 20, 90, 150, 0.97)], "$");
    expect(v.pick?.label).toBe("Sure");
    expect(v.text).toMatch(/Gamble/);
  });
  it("says so when today is best", () =>
    expect(verdictFor([option("A", -90, -50, -10, 0.02)], "$").text).toBe("Nothing here does better than today."));
  it("only tries changes each shop can make", () => {
    for (const b of Object.values(SAMPLES))
      for (const goal of [
        { find: "price", product: b.products[0]!.id },
        { find: "staff" },
        { find: "hours" },
        { find: "anything" },
      ] as const) {
        const options = optionsFor(b, goal);
        expect(options.length, `${b.kind} ${goal.find}`).toBeGreaterThan(3);
        expect(new Set(options.map((o) => o.label)).size).toBe(options.length);
        for (const o of options)
          for (const h of applyChanges(b, o.changes).open) if (h) expect(h.to).toBeGreaterThan(h.from);
      }
  });
  it("puts a happy hour inside opening hours", () => {
    const q = quietStretch(cafe)!;
    expect(q.from).toBeGreaterThan(8);
    expect(q.to).toBeLessThan(17);
  });
});

it("describes and warns about every kind of change", () => {
  const every: Change[] = [
    { type: "offer", product: "all", percent: -10, group: "students", share: 0.15, guessed: true },
    { type: "staffOn", days: [6], count: 3 },
    { type: "visitors", percent: -15, because: "rival", guessed: true },
    { type: "spend", amount: 50, per: "week", on: "flyers" },
    { type: "wage", perHour: 16 },
    { type: "rent", perWeek: 50 },
    { type: "unitCost", product: "croissant", percent: 10 },
    { type: "seats", count: 24 },
    { type: "speed", percent: 20 },
    { type: "delivery", orders: 10, fee: 30, guessed: true },
  ];
  expect(describeAll(cafe, every)).not.toMatch(/undefined|NaN/);
  expect(cautions(cafe, every).join(" ")).not.toMatch(/undefined|NaN/);
  expect(
    facts(run(every, cafe, 10), cafe, every)
      .map((f) => f.text)
      .join(" "),
  ).not.toMatch(/undefined|NaN/);
});

describe("warnings about a price at certain times", () => {
  const at = (percent: number) =>
    cautions(cafe, [{ type: "offer", product: "all", percent, days: [6], from: 9, to: 12 }]).join(" ");
  it("a discount makes people wait for it", () => expect(at(-20)).toMatch(/assumed to wait for it/));
  it("a price rise does not, and rests on the least proven part", () => {
    expect(at(20)).not.toMatch(/wait for it|offer/);
    expect(at(20)).toMatch(/larger than any we could check/);
    expect(at(10)).toMatch(/least proven part/);
  });
});

describe("the sliders", () => {
  const move = (part: Partial<Levers>) => leverChanges(cafe, { ...leversAtRest(cafe), ...part });
  it("say nothing until one is moved", () => expect(move({})).toEqual([]));
  it("send the difference in the bills, and not the new total", () => {
    const week = cafe.fixedCostPerDay * 7;
    expect(move({ rent: -10 })).toEqual([{ type: "rent", perWeek: -Math.round(week / 10) }]);
    expect(run(move({ rent: -10 })).profitChange.likely).toBeCloseTo(Math.round(week / 10), 0);
  });
  it("move every closing time together, and never open a closed day", () => {
    const [c] = move({ to: closesAt(cafe) + 1 });
    expect(c).toMatchObject({ type: "hours", to: closesAt(cafe) + 1 });
    expect(c!.type === "hours" && c!.days.includes(0)).toBe(false);
  });
  it("describe even ten changes in a text that can be saved", () => {
    const all = move({
      percent: 10,
      staff: 4,
      to: 20,
      stock: 20,
      seats: 30,
      rent: 10,
      wage: 10,
      goods: 10,
      visitors: 10,
    });
    expect(all.length).toBeGreaterThan(8);
    expect(describeAll(cafe, all).length).toBeGreaterThan(200);
    expect(describeAll(cafe, all).length).toBeLessThan(LONGEST_QUESTION);
  });
});
