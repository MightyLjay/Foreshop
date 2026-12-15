import { describe, expect, it } from "vitest";
import { applyChanges, longestQueue, SAMPLES, simulate, soldOutAt, tally, twinOf, typicalDay, type Change } from "@/engine";

const cafe = SAMPLES.cafe!;
const day = (changes: Change[], weekday?: 1 | 5 | 6) => typicalDay(cafe, changes, weekday);

describe("the day the shops act out", () => {
  it("is close to the average result, not a fluke", () => {
    for (const changes of [[{ type: "price", product: "all", percent: 10 }], [{ type: "staff", count: 3 }], [{ type: "stock", product: "croissant", percent: 50 }]] as Change[][]) {
      const s = day(changes, 5);
      const average = simulate(cafe, { title: "", changes }, { futures: 60 });
      const shown = s.after.served - s.before.served;
      const perDay = (average.after.served - average.before.served) / 6;
      expect(Math.abs(shown - perDay)).toBeLessThan(14);
    }
  });

  it("is the same every time", () => {
    const changes: Change[] = [{ type: "price", product: "all", percent: 8 }];
    expect(day(changes).seed).toBe(day(changes).seed);
  });

  it("never picks a day when both shops are closed", () => {
    expect(day([{ type: "staff", count: 3 }]).weekday).not.toBe(0);
  });

  it("picks a newly opened day when that is the decision", () => {
    expect(day([{ type: "hours", days: [0], from: 9, to: 15 }]).weekday).toBe(0);
  });
});

describe("key moments", () => {
  it("says when a longer queue forms in the shop with fewer staff", () => {
    const s = day([{ type: "staff", count: 4 }], 6);
    const queue = s.moments.find((m) => m.kind === "queue");
    expect(queue?.side).toBe("today");
    expect(longestQueue(s.before).length).toBeGreaterThan(longestQueue(s.after).length);
  });

  it("shows customers lost to a price rise in the changed shop only", () => {
    const s = day([{ type: "price", product: "all", percent: 20 }], 6);
    const price = s.moments.find((m) => m.kind === "price");
    expect(price?.side).toBe("change");
    const visit = s.after.visits.find((v) => v.customer.id === price?.customer);
    expect(visit?.bought).toBe(false);
    expect(visit && twinOf(s.before, visit)?.bought).toBe(true);
  });

  it("is in time order and has nothing to say when nothing changes", () => {
    const times = day([{ type: "price", product: "all", percent: -15 }], 6).moments.map((m) => m.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(day([], 6).moments).toEqual([]);
  });

  it("reports extra opening hours", () => {
    expect(day([{ type: "hours", days: [1, 2, 3, 4, 5, 6], from: 8, to: 20 }], 5).moments.some((m) => m.kind === "extraHours")).toBe(true);
  });
});

describe("running totals", () => {
  it("end the day at the day's real totals", () => {
    const s = day([{ type: "price", product: "all", percent: 10 }], 6);
    const end = tally(s.after, 86400);
    expect(end.served).toBe(s.after.served);
    expect(end.sales).toBeCloseTo(s.after.revenue, 5);
    expect(tally(s.after, 0)).toEqual({ served: 0, sales: 0, left: 0 });
  });

  it("finds the sell-out time from what was actually sold", () => {
    const changed = applyChanges(cafe, [{ type: "stock", product: "croissant", percent: -60 }]);
    const s = day([{ type: "stock", product: "croissant", percent: -60 }], 6);
    const stock = changed.products.find((p) => p.id === "croissant")!.dailyStock!;
    const sold = s.after.visits.flatMap((v) => v.items).filter((i) => i === "croissant").length;
    const at = soldOutAt(s.after, "croissant", stock);
    expect(at !== null).toBe(sold >= stock);
  });
});
