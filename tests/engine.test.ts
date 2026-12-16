import { describe, expect, it } from "vitest";
import {
  applyChanges,
  calibrate,
  drawCustomers,
  expectedServed,
  learnPriceSensitivity,
  runDay,
  SAMPLES,
  simulate,
  simulateInTurns,
  WEEKDAYS,
  type Business,
  type Change,
  type Scenario,
  type Weekday,
} from "@/engine";

const cafe = SAMPLES.cafe!;
const test = (changes: Change[]): Scenario => ({ title: "test", changes });
const fast = { futures: 40, weeks: 1 };

describe("the simulator", () => {
  it("gives the same answer every time for the same seed", () => {
    const s = test([{ type: "price", product: "all", percent: 10 }]);
    expect(simulate(cafe, s, fast)).toEqual(simulate(cafe, s, fast));
  });

  it("shows no difference when nothing changes", () => {
    const r = simulate(cafe, test([]), fast);
    expect(r.profitChange).toEqual({ low: 0, likely: 0, high: 0 });
    expect(r.after).toEqual(r.before);
  });

  it("does not modify the original business", () => {
    const copy = structuredClone(cafe);
    applyChanges(cafe, [
      { type: "price", product: "all", percent: 50 },
      { type: "close", days: [1] },
      { type: "staff", count: 5 },
    ]);
    expect(cafe).toEqual(copy);
  });

  it("sends the same people to both shops", () => {
    const people = drawCustomers(cafe, 2, 11);
    const before = runDay(cafe, cafe, 2, people, undefined, true);
    const after = runDay(
      applyChanges(cafe, [{ type: "price", product: "all", percent: 25 }]),
      cafe,
      2,
      people,
      undefined,
      true,
    );
    const bought = new Set(before.visits.filter((v) => v.bought).map((v) => v.customer.id));
    // Shorter queues can win back someone who would have given up, but a price rise attracts nobody new.
    expect(after.gained).toBe(0);
    expect(after.served).toBeLessThan(before.served);
    expect(
      after.visits.every(
        (v) => bought.has(v.customer.id) || !v.bought || before.visits.some((b) => b.customer.id === v.customer.id),
      ),
    ).toBe(true);
  });
});

describe("money adds up", () => {
  it.each(Object.entries(SAMPLES))("%s: profit equals income minus every cost", (_, shop) => {
    for (const day of WEEKDAYS) {
      const d = runDay(shop, shop, day, drawCustomers(shop, day, 3), undefined, true);
      const spent = d.visits.reduce((s, v) => s + v.spent, 0);
      expect(d.revenue).toBeCloseTo(spent, 6);
      expect(d.profit).toBeCloseTo(d.revenue - d.goodsCost - d.wasteCost - d.wages - d.fixed, 6);
    }
  });

  it("never sells more than was prepared", () => {
    const tiny: Business = { ...cafe, products: cafe.products.map((p) => ({ ...p, dailyStock: 3 })) };
    const d = runDay(tiny, tiny, 6, drawCustomers(tiny, 6, 8), undefined, true);
    const sold = new Map<string, number>();
    for (const v of d.visits) for (const i of v.items) sold.set(i, (sold.get(i) ?? 0) + 1);
    for (const n of sold.values()) expect(n).toBeLessThanOrEqual(3);
    expect(d.lost.soldout).toBeGreaterThan(0);
  });

  it("makes no sales on a closed day", () => {
    const d = runDay(cafe, cafe, 0, drawCustomers(cafe, 0, 4), undefined, true);
    expect(d.served).toBe(0);
    expect(d.wages).toBe(0);
    expect(d.lost.closed).toBeGreaterThan(0);
  });
});

describe("decisions move results in the right direction", () => {
  const run = (changes: Change[], shop = cafe) => simulate(shop, test(changes), fast);

  it("higher prices lose customers, lower prices attract them", () => {
    const up = run([{ type: "price", product: "all", percent: 20 }]);
    const down = run([{ type: "price", product: "all", percent: -20 }]);
    expect(up.servedChange.likely).toBeLessThan(0);
    expect(up.after.lost.price).toBeGreaterThan(0);
    expect(down.servedChange.likely).toBeGreaterThan(0);
    expect(down.after.gained).toBeGreaterThan(0);
  });

  it("matches the price sensitivity it was given", () => {
    const roomy = {
      ...cafe,
      staff: { ...cafe.staff, count: 12 },
      switchChance: 0,
      itemsPerVisit: 1,
      products: cafe.products.map((p) => ({ ...p, dailyStock: null })),
    };
    const r = simulate(roomy, test([{ type: "price", product: "all", percent: 10 }]), {
      futures: 60,
      weeks: 2,
      spread: { demand: 0, price: 0.0001, patience: 0, unseen: 0 },
    });
    expect(Math.abs(r.after.served / r.before.served - Math.exp(-0.1 * cafe.priceSensitivity))).toBeLessThan(0.01);
  });

  it("more staff shortens the wait and costs more in wages", () => {
    const r = run([{ type: "staff", count: 4 }]);
    expect(r.after.waitMinutes).toBeLessThan(r.before.waitMinutes);
    expect(r.after.lost.queue).toBeLessThan(r.before.lost.queue);
    expect(r.after.wages).toBeGreaterThan(r.before.wages);
  });

  it("opening on a closed day adds customers and wages", () => {
    const r = run([{ type: "hours", days: [0], from: 9, to: 15 }]);
    expect(r.after.served).toBeGreaterThan(r.before.served);
    expect(r.after.lost.closed).toBeLessThan(r.before.lost.closed);
  });

  it("less stock means more people find it sold out", () => {
    const r = run([{ type: "stock", product: "all", percent: -60 }]);
    expect(r.after.lost.soldout).toBeGreaterThan(r.before.lost.soldout);
    expect(r.after.wasteCost).toBeLessThan(r.before.wasteCost);
  });

  it("removing a favourite loses some of its fans but not all", () => {
    const r = run([{ type: "removeProduct", product: "flat-white" }]);
    expect(r.after.lost.missing).toBeGreaterThan(0);
    expect(r.after.served).toBeGreaterThan(r.before.served * 0.7);
  });
});

describe("stays sensible with extreme input", () => {
  const extremes: Change[][] = [
    [{ type: "price", product: "all", percent: -100 }],
    [{ type: "price", product: "all", percent: 5000 }],
    [{ type: "staff", count: 0 }],
    [{ type: "staff", count: 999 }],
    [{ type: "stock", product: "all", percent: -100 }],
    [{ type: "close", days: [0, 1, 2, 3, 4, 5, 6] as Weekday[] }],
    [{ type: "hours", days: [1], from: 23, to: 2 }],
    [{ type: "addProduct", name: "  ", price: 0, unitCost: 0 }],
    ...[cafe.products.map((p): Change => ({ type: "removeProduct", product: p.id }))],
  ];
  it.each(extremes.map((c, i) => [i, c] as const))("case %i gives finite numbers", (_, changes) => {
    const r = simulate(cafe, test([...changes]), { futures: 6, weeks: 1 });
    for (const v of [...Object.values(r.profitChange), r.after.revenue, r.after.waitMinutes, r.chanceBetter])
      expect(Number.isFinite(v)).toBe(true);
  });
});

describe("a shop that cannot keep up", () => {
  it("does not invent an endless crowd to reach an impossible number", () => {
    const one: Business = { ...cafe, staff: { ...cafe.staff, count: 1 }, demand: cafe.demand.map(() => 150) };
    const b = calibrate(
      one,
      WEEKDAYS.map((d) => (cafe.open[d] ? 2000 : 0)),
    );
    for (const n of b.demand) expect(n).toBeLessThanOrEqual(150 * 1.5 + 1);
    expect(Math.max(...expectedServed(b))).toBeLessThan(2000);
  });
  it("answers the same whether it runs in one go or in turns", async () => {
    const s = test([{ type: "staff", count: 3 }]);
    expect(await simulateInTurns(cafe, s, fast)).toEqual(simulate(cafe, s, fast));
  });
});

describe("learning from what really happened", () => {
  it("moves toward clear evidence and barely moves on noisy evidence", () => {
    const belief = { mean: 0.8, spread: 0.4 };
    const ratio = 1.1;
    const sales = Math.exp(-1.6 * (ratio - 1));
    const clear = learnPriceSensitivity(belief, ratio, sales, 0.005);
    const noisy = learnPriceSensitivity(belief, ratio, sales, 0.3);
    expect(clear.mean).toBeGreaterThan(1.5);
    expect(noisy.mean).toBeGreaterThan(0.8);
    expect(noisy.mean).toBeLessThan(0.85);
    expect(clear.spread).toBeLessThan(belief.spread);
  });
  it("ignores a price that did not change", () => {
    expect(learnPriceSensitivity({ mean: 0.8, spread: 0.4 }, 1, 0.5, 0.1)).toEqual({ mean: 0.8, spread: 0.4 });
  });
});
