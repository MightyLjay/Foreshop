import { describe, expect, it } from "vitest";
import { SAMPLES, staffOn, typicalDay } from "@/engine";
import { STYLES } from "@/insight/style";
import { buildPlan, seatsShown, type ShopPlan } from "@/scene/plan";
import { makeCrowd, type Body } from "@/scene/walk";

const RATE = 240,
  FRAME = 1 / 30;
/** Walks one sample shop through its day and shows every frame to `look`. */
function walk(
  id: string,
  look: (bodies: Body[], plan: ShopPlan, before: Map<Body, [number, number]>) => void,
  hours?: [from: number, to: number],
) {
  const business = SAMPLES[id]!,
    story = typicalDay(business, []),
    open = business.open[story.weekday]!;
  const plan = buildPlan(STYLES[id]!, staffOn(business, story.weekday), seatsShown(business.seats, business.seats));
  const crowd = makeCrowd(story.before, plan, staffOn(business, story.weekday), open);
  const [from, to] = hours ?? [open.from, open.to];
  const was = new Map<Body, [number, number]>();
  for (let t = from * 3600; t < to * 3600; t += RATE * FRAME) {
    const { bodies } = crowd.step(FRAME, { time: t, rate: RATE, cuts: 0 });
    look(bodies, plan, was);
    for (const b of bodies) was.set(b, [b.x, b.z]);
  }
}
const standing = (b: Body) => b.actor !== null && b.sit < 0.3;

describe.each(["cafe", "grocery", "salon"])("people in the %s", (id) => {
  it("walk in and out through the door, never through a wall", () => {
    const crossings: number[] = [],
      outside: number[] = [];
    walk(id, (bodies, plan, was) => {
      for (const b of bodies) {
        const before = was.get(b);
        if (before && before[1] > 0 !== b.z > 0) crossings.push(b.x - plan.doorX);
        if (b.z < -0.3 && (Math.abs(b.x) > plan.width / 2 - 0.1 || b.z < -plan.depth)) outside.push(b.x);
      }
    });
    expect(crossings.length).toBeGreaterThan(40);
    expect(crossings.filter((x) => Math.abs(x) > 0.75)).toEqual([]);
    expect(outside).toEqual([]);
  });
  it("move at a walking pace on screen, without sudden jumps", () => {
    let fastest = 0;
    walk(id, (bodies, _, was) => {
      for (const b of bodies) {
        const p = was.get(b);
        if (p) fastest = Math.max(fastest, Math.hypot(b.x - p[0], b.z - p[1]));
      }
    });
    expect(fastest).toBeGreaterThan(0.05);
    expect(fastest).toBeLessThan(0.4);
  });
  it("do not stand inside each other", () => {
    let close = 0,
      pairs = 0;
    walk(id, (bodies) => {
      const up = bodies.filter((b) => standing(b) && b.path.length === 0);
      for (const [i, a] of up.entries())
        for (const b of up.slice(i + 1)) {
          pairs++;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 0.25) close++;
        }
    });
    expect(close / Math.max(1, pairs)).toBeLessThan(0.02);
  });
});

describe("a jump in time", () => {
  it("puts everybody in place at once, and nobody works before opening", () => {
    const business = SAMPLES.cafe!,
      story = typicalDay(business, []),
      open = business.open[story.weekday]!;
    const plan = buildPlan(STYLES.cafe!, staffOn(business, story.weekday), 10);
    const crowd = makeCrowd(story.before, plan, 3, open);
    const noon = crowd.step(FRAME, { time: 12 * 3600, rate: RATE, cuts: 1 }).bodies;
    expect(noon.filter((b) => b.actor).length).toBeGreaterThan(0);
    expect(noon.every((b) => b.path.length === 0)).toBe(true);
    expect(crowd.find(-1)).toBeDefined();
    crowd.step(FRAME, { time: (open.from - 1) * 3600, rate: RATE, cuts: 2 });
    expect(crowd.find(-1)).toBeUndefined();
  });
});
