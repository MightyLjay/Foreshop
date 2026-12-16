import { describe, expect, it } from "vitest";
import { PARK } from "@/scene/layout";
import { bustle, hides, makeStrollers, makeTraffic } from "@/scene/traffic";

const LONG = { car: 4.2, van: 4.8 };

describe("traffic", () => {
  it("never lets two vehicles touch, at any hour", () => {
    const t = makeTraffic();
    for (let i = 0; i < 20_000; i++) {
      const list = t.step(0.1, (i / 100) % 24);
      for (let a = 0; a < list.length; a++)
        for (let b = a + 1; b < list.length; b++) {
          const m = list[a]!,
            n = list[b]!;
          // Different lanes pass each other closely. In one lane there has to be room between them.
          if (Math.abs(m.z - n.z) > 2.8 || Math.abs(m.x - n.x) > 20) continue;
          expect(Math.hypot(m.x - n.x, m.z - n.z), `${i}`).toBeGreaterThan((LONG[m.kind] + LONG[n.kind]) / 2 + 4);
        }
    }
  });
  it("moves smoothly and points where it goes", () => {
    const t = makeTraffic();
    let before = t.step(0, 9);
    for (let i = 0; i < 4000; i++) {
      const now = t.step(0.05, 9);
      for (const v of now) {
        const was = before.find((w) => w.id === v.id);
        if (!was) {
          // Only at the far ends do vehicles appear.
          expect(Math.max(Math.abs(v.x), -v.z)).toBeGreaterThan(140);
          continue;
        }
        const dx = v.x - was.x,
          dz = v.z - was.z;
        expect(Math.cos(v.turn) * dx - Math.sin(v.turn) * dz).toBeGreaterThan(0.39);
      }
      before = now;
    }
  });
  it("is busier at rush hour than at night", () => {
    const average = (hour: number) => {
      const t = makeTraffic();
      let sum = 0;
      for (let i = 0; i < 3000; i++) sum += t.step(0.5, hour).length;
      return sum / 3000;
    };
    expect(average(8.5)).toBeGreaterThan(average(3) * 3);
    for (let h = 0; h < 24; h += 0.5) expect(bustle(h)).toBeLessThanOrEqual(1);
  });
});

describe("the view of the shops", () => {
  it("is never blocked by a van", () => {
    const t = makeTraffic();
    for (let i = 0; i < 8000; i++)
      for (const v of t.step(0.25, 8.3)) if (v.kind === "van") expect(Math.abs(v.x)).toBeGreaterThan(36);
  });
  it("makes cars step aside close by, but not from the usual distance", () => {
    const eye = (y: number, z: number) => ({ x: 0, y, z });
    expect(hides(eye(3.4, 25), { x: 2, z: 8 }, 2.3, 1.3)).toBe(false);
    expect(hides(eye(1.5, 13), { x: 2, z: 8 }, 2.3, 1.3)).toBe(true);
    expect(hides(eye(3.4, 25), { x: 60, z: 8 }, 2.3, 2)).toBe(false);
    // Nobody passes through the viewer either.
    expect(hides(eye(1.7, 8), { x: 1, z: 8.4 }, 2.3, 1.3)).toBe(true);
    expect(hides(eye(1.7, 4), { x: 0, z: 12 }, 2.3, 1.3)).toBe(false);
  });
});

describe("people out for a walk", () => {
  it("stay off the road, out of the flowers and away from the shops", () => {
    const s = makeStrollers();
    for (let i = 0; i < 20_000; i++)
      for (const p of s.step(0.1, 12)) {
        expect(p.z).toBeGreaterThan(13);
        if (p.z > PARK.front) {
          expect(Math.abs(p.z - PARK.walk)).toBeLessThan(5);
          if (!p.bench) expect(Math.hypot(p.x, p.z - PARK.walk)).toBeGreaterThan(2.9);
        } else expect(p.z).toBeLessThan(15.2);
      }
  });
  it("face the way they walk", () => {
    const s = makeStrollers();
    let before = s.step(0, 12);
    for (let i = 0; i < 5000; i++) {
      const now = s.step(0.05, 12);
      for (const p of now) {
        const was = before.find((w) => w.seed === p.seed);
        if (!was || p.bench) continue;
        const dx = p.x - was.x,
          dz = p.z - was.z,
          d = Math.hypot(dx, dz);
        expect(Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz).toBeGreaterThan(d * 0.98);
      }
      before = now;
    }
  });
});
