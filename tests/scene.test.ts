import { describe, expect, it } from "vitest";
import { STYLES } from "@/insight/style";
import { buildPlan } from "@/scene/plan";
import { BLOCK, buildTown, HOUSE, PARK, PARK_LAMPS, planCars, planHouses, planPark, planTrees } from "@/scene/layout";

const houses = planHouses();
/** Ground a house covers: from its front to its back. */
const covers = (h: (typeof houses)[number]) => ({
  x0: h.x - HOUSE.width / 2,
  x1: h.x + HOUSE.width / 2,
  z0: h.facing ? h.z : h.z - HOUSE.depth,
  z1: h.facing ? h.z + HOUSE.depth : h.z,
});

describe("the neighbourhood", () => {
  it("never puts two houses in the same place", () => {
    const e = 0.01;
    for (const [i, a] of houses.entries())
      for (const b of houses.slice(i + 1)) {
        const p = covers(a),
          q = covers(b);
        expect(p.x0 < q.x1 - e && q.x0 < p.x1 - e && p.z0 < q.z1 - e && q.z0 < p.z1 - e).toBe(false);
      }
  });
  it("leaves the shops' own row and every side street free of houses", () => {
    for (const h of houses) {
      const c = covers(h);
      expect(c.x1 > -BLOCK.width / 2 && c.x0 < BLOCK.width / 2 && c.z1 > -HOUSE.depth).toBe(false);
      const fromStreet = Math.abs((((h.x - BLOCK.across / 2) % BLOCK.across) + BLOCK.across) % BLOCK.across);
      expect(Math.min(fromStreet, BLOCK.across - fromStreet) - HOUSE.width / 2).toBeGreaterThan(4.9);
    }
  });
  it("keeps the view of the shops clear of park trees, lamps and parked cars", () => {
    for (const t of planPark()) {
      expect(Math.abs(t.x)).toBeGreaterThan(14);
      expect(t.z).toBeGreaterThan(PARK.front);
      expect(Math.abs(t.z - PARK.walk)).toBeGreaterThan(2.5);
    }
    for (const [x] of PARK_LAMPS) expect(Math.abs(x)).toBeGreaterThan(12);
    for (const c of planCars()) if (c.z > 0) expect(Math.abs(c.x)).toBeGreaterThan(18);
  });
  it("plants no tree in a house or on the main road", () => {
    for (const t of planTrees()) {
      expect(t.z).toBeLessThan(3.6);
      expect(
        houses.some((h) => {
          const c = covers(h);
          return t.x > c.x0 && t.x < c.x1 && t.z > c.z0 && t.z < c.z1;
        }),
      ).toBe(false);
    }
  });
  it("is the same on every visit and small enough to draw every frame", () => {
    expect(planHouses()).toEqual(houses);
    const t = buildTown(8.75),
      sum = Object.values(t).reduce((n, f) => n + f.triangles, 0);
    expect(sum).toBeGreaterThan(20_000);
    expect(sum).toBeLessThan(90_000);
    for (const f of Object.values(t))
      expect([...f.build().getAttribute("position").array].every(Number.isFinite)).toBe(true);
  });
  it("shows the fronts of houses, not their backs", () => {
    const n = buildTown(8.75).panes.build().getAttribute("normal");
    for (let i = 0; i < n.count; i++) expect(n.getZ(i)).toBeGreaterThan(-0.1);
  });
});

describe("downloads", () => {
  it("lists every model and surface a shop needs before it is built", async () => {
    const { needsOf } = await import("@/scene/Fetch");
    for (const style of Object.values(STYLES)) {
      const plan = buildPlan(style, 2, 6, [{ index: 0, name: "Bread" }]),
        needs = needsOf([plan]);
      for (const p of [...plan.props, ...plan.goods])
        if (!p.model.startsWith("@")) expect(needs.models).toContain(p.model);
      expect(needs.surfaces).toEqual(expect.arrayContaining([style.floor, style.backWall, style.counter]));
      expect(needs.models.some((m) => m.startsWith("@"))).toBe(false);
    }
  });
});

describe("the sky", () => {
  it("has sensible colours at every minute and changes without jumps", async () => {
    const { skyAt } = await import("@/scene/Sky");
    let last = skyAt(0);
    for (let m = 1; m <= 24 * 60; m++) {
      const s = skyAt(m / 60);
      for (const k of ["zenith", "horizon", "cloud", "shade", "glow"] as const)
        for (const c of ["r", "g", "b"] as const) {
          expect(s[k][c]).toBeGreaterThanOrEqual(0);
          expect(s[k][c]).toBeLessThanOrEqual(1);
          expect(Math.abs(s[k][c] - last[k][c])).toBeLessThan(0.03);
        }
      last = s;
    }
    expect(skyAt(12).light).toBeGreaterThan(skyAt(21).light);
  });
});

describe("who holds the camera", () => {
  it("leaves the view to the visitor once they take it, until the next test", async () => {
    const { useShop } = await import("@/state/shop");
    const s = useShop.getState();
    s.tour(true);
    s.take();
    expect(useShop.getState()).toMatchObject({ touring: false, taken: true });
    // A tour the visitor asks for themselves still runs, and taking the view ends it again.
    s.tour(true);
    expect(useShop.getState().touring).toBe(true);
    s.take();
    expect(useShop.getState().touring).toBe(false);
  });
  it("counts a request for the place already shown, so the camera goes back there", async () => {
    const { useShop } = await import("@/state/shop");
    const before = useShop.getState().looks;
    useShop.getState().look("wide");
    useShop.getState().look("wide");
    expect(useShop.getState()).toMatchObject({ focus: "wide", looks: before + 2 });
  });
});
