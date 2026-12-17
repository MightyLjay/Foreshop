import { describe, expect, it } from "vitest";
import { applyChanges, busiestSeats, SAMPLES, simulate, typicalDay, type Change } from "@/engine";
import { explain } from "@/insight";
import { draftFrom, toBusiness } from "@/insight/draft";
import { KINDS } from "@/insight/kinds";
import { boardText } from "@/scene/Dressing";
import { STYLES } from "@/insight/style";
import { along, buildPlan, ROOM, seatsShown } from "@/scene/plan";

const shop = SAMPLES.cafe!;
const after = (...changes: Change[]) => applyChanges(shop, changes);
const board = (weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6, ...changes: Change[]) => boardText(after(...changes), shop, weekday);

describe("seats in the street", () => {
  it("fills the room today and adds or removes exactly what a change says", () => {
    expect(seatsShown(18, 18)).toBe(18);
    expect(seatsShown(18, 26)).toBe(26);
    expect(seatsShown(18, 12)).toBe(12);
    expect(seatsShown(6, 8)).toBe(8);
    expect(seatsShown(36, 36)).toBe(ROOM.inside + ROOM.outside - 6);
    expect(seatsShown(36, 42)).toBe(ROOM.inside + ROOM.outside);
    expect(seatsShown(18, 60)).toBe(ROOM.inside + ROOM.outside);
    expect(seatsShown(18, 0)).toBe(0);
  });
  it("puts the extra tables on the pavement and leaves a way past them", () => {
    const plan = buildPlan(STYLES.cafe!, 2, 26);
    const outside = plan.seats.filter((s) => s.at[1] > 0);
    expect(plan.seats).toHaveLength(26);
    expect(outside).toHaveLength(10);
    for (const s of outside) {
      // At the kerb, or on a bench against the window, with a walkway between them.
      expect(s.at[1] > 1.9 || s.at[1] < 0.6, `${s.at}`).toBe(true);
      expect(s.at[1]).toBeLessThan(3.55);
      expect(Math.abs(s.at[0] - plan.doorX)).toBeGreaterThan(1.5);
    }
    // Nobody sits on top of anybody else.
    for (const [i, a] of plan.seats.entries())
      for (const b of plan.seats.slice(i + 1))
        expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])).toBeGreaterThan(0.55);
    // The line outside the door does not run through a table.
    for (let d = 0; d < 14; d += 0.4) {
      const q = along(plan.queue, d).at;
      for (const s of outside) expect(Math.hypot(q[0] - s.at[0], q[1] - s.at[1])).toBeGreaterThan(0.6);
    }
  });
  it("says how full it gets when seats change", () => {
    const day = typicalDay(shop, [{ type: "seats", count: 24 }]);
    const told = day.moments.find((m) => m.kind === "seats");
    const most = busiestSeats(day.before, shop.seats);
    expect(most.taken).toBeGreaterThan(0);
    expect(most.taken).toBeLessThanOrEqual(shop.seats);
    expect(told?.time).toBe(most.time);
  });
  it("explains why more seats change nothing when nobody is turned away", () => {
    const changes: Change[] = [{ type: "seats", count: 40 }];
    const e = explain(simulate(shop, { title: "", changes }), shop, changes);
    expect(e.reasons[0]).toMatch(/every seat is taken/);
  });
  it("starts cafés and bars with a believable number of seats", () => {
    const seats = (id: string) => toBusiness(draftFrom(KINDS.find((k) => k.id === id)!)).seats;
    expect(seats("cafe")).toBeGreaterThanOrEqual(16);
    expect(seats("bar")).toBeGreaterThanOrEqual(30);
  });
});

describe("the board outside", () => {
  it("announces a happy hour with its times, only on the days it runs", () => {
    const happy: Change = { type: "offer", product: "all", percent: -20, from: 15, to: 17, days: [1, 2] };
    expect(board(1, happy)).toMatchObject({ small: "Happy hour", big: "20% off", foot: "3 pm to 5 pm" });
    expect(board(3, happy).big).not.toContain("off");
  });
  it("names the product or the group an offer is for", () => {
    expect(board(1, { type: "offer", product: "tea", percent: -50, twoForOne: true })).toMatchObject({
      small: "Tea",
      big: "2 for 1",
    });
    expect(board(1, { type: "offer", product: "all", percent: -10, group: "students", share: 0.15 })).toMatchObject({
      small: "For students",
      big: "10% off",
    });
  });
  it("says that the shop delivers", () => {
    expect(board(1, { type: "delivery", orders: 10, fee: 30 }).big).toBe("We deliver");
  });
});

describe("the story of the day", () => {
  it("shows when an offer starts and what it brings", () => {
    const day = typicalDay(shop, [{ type: "offer", product: "all", percent: -20, from: 14, to: 16 }]);
    const told = day.moments.find((m) => m.kind === "offer");
    expect(told?.time).toBeGreaterThanOrEqual(14 * 3600);
    expect(told?.text).toMatch(/^The offer starts\. \d+ people buy something before it ends, and \d+ in today's shop$/);
  });
});
