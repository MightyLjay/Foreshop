import { describe, expect, it } from "vitest";
import { SAMPLES, staffOn, switchedShop, typicalDay, type Change, type Visit } from "@/engine";
import { meetingKey, nextToMeet } from "@/insight/meet";
import { STYLES } from "@/insight/style";
import { castActors, CROSSING, startOf } from "@/scene/crowd";
import { buildPlan, seatsShown } from "@/scene/plan";
import { GAP, rowFor, shopX } from "@/scene/views";
import { makeCrowd } from "@/scene/walk";

const cafe = SAMPLES.cafe!;
const changes: Change[] = [{ type: "rival", news: "opens", price: -15, walk: 0 }];
const story = typicalDay(cafe, changes, 5);
const plan = buildPlan(STYLES.cafe!, staffOn(cafe, 5), seatsShown(cafe.seats, cafe.seats));
const theirs = story.rival!.day,
  crossed = theirs.visits.filter((v) => v.from === "you"),
  gone = new Set(crossed.map((v: Visit) => v.customer.id)),
  apart = plan.width + 2 * GAP;

describe("three shops in a row", () => {
  it("stand next to each other with the same gap, the rival beside the changed shop", () => {
    const [a, b, c] = (["today", "change", "rival"] as const).map((s) => shopX(plan.width, s));
    expect(b! - a!).toBeCloseTo(apart);
    expect(c! - b!).toBeCloseTo(apart);
    const row = rowFor(plan.width, true);
    expect(row.right).toBeGreaterThan(c! + plan.width / 2);
    expect(rowFor(plan.width, false).right).toBeLessThan(c! - plan.width / 2 + 1);
  });
});

describe("people who go to the other shop", () => {
  it("are only called your customers when they would have come to you", () => {
    const yours = crossed.filter((v) => switchedShop(v) && v.bought).length;
    expect(yours).toBeLessThan(crossed.length);
    expect(yours).toBeLessThanOrEqual(story.before.visits.length);
    expect(story.moments.find((m) => m.kind === "rival")!.text).toContain(`. ${yours} do that day`);
  });

  it("are introduced in the shop they went to, and before anybody else there", () => {
    const visit = crossed.find(switchedShop)!,
      time = (visit.arrive + visit.leave) / 2;
    expect(nextToMeet(story, ["rival"], time, new Set())!.visit.from).toBe("you");
    const met = new Set<string>();
    for (let i = 0; i < story.after.visits.length; i++) {
      const m = nextToMeet(story, ["change"], time, met)!;
      expect(gone.has(m.visit.customer.id)).toBe(false);
      met.add(meetingKey(m));
    }
  });

  it("are drawn in one shop only, and set out from the door of the other", () => {
    expect(crossed.length).toBeGreaterThan(5);
    const here = castActors(story.after, plan, gone).map((a) => a.visit.customer.id);
    for (const id of gone) expect(here).not.toContain(id);
    for (const a of castActors(theirs, plan))
      if (a.visit.from) expect(startOf(a, plan, -apart)[0]).toBeCloseTo(plan.doorX - apart);
  });

  it("walk over on the pavement, saying why", () => {
    const crowd = makeCrowd(theirs, plan, staffOn(cafe, 5), cafe.open[5]!, { x: -apart });
    const first = crossed[0]!,
      rate = 30;
    const said = new Set<string>();
    let far = 0;
    for (let t = first.arrive - 12 * rate; t < first.arrive + 60; t += rate / 30) {
      const { bodies, thoughts } = crowd.step(1 / 30, { time: t, rate, cuts: 0 });
      const me = bodies.find((b) => b.actor?.visit.customer.id === first.customer.id);
      if (me) far = Math.min(far, me.x);
      if (me && me.z < 0) expect(Math.abs(me.x)).toBeLessThan(plan.width / 2);
      for (const x of thoughts) if (x.id === first.customer.id) said.add(x.text);
    }
    expect(far).toBeLessThan(-plan.width / 2);
    expect([...said]).toContain(CROSSING[first.because!]);
  });
});
