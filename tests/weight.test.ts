import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { draftFrom, toBusiness } from "@/insight/draft";
import { KINDS } from "@/insight/kinds";
import { LIGHT, needsOf } from "@/scene/Fetch";
import { surfaceFiles } from "@/scene/materials";
import { modelUrl } from "@/scene/Models";
import { buildPlan } from "@/scene/plan";

/** The most one shop and its street may download, in bytes. It was 6 MB before everything was compressed again. */
const LIMIT = 2.4 * 1024 * 1024;

describe("the 3D street stays light", () => {
  for (const kind of KINDS)
    it(`sends little for a ${kind.label}`, () => {
      const b = toBusiness(draftFrom(kind), false);
      const stocked = b.products.flatMap((p, i) => (p.dailyStock === null ? [] : [{ index: i, name: p.name }]));
      const { surfaces, models } = needsOf([buildPlan(kind.style, b.staff.count, b.seats, stocked)]);
      const files = [LIGHT, ...surfaces.flatMap(surfaceFiles), ...models.map(modelUrl)].map((f) => `public${f}`);
      expect(files.filter((f) => !existsSync(f))).toEqual([]);
      const size = files.reduce((sum, f) => sum + statSync(f).size, 0);
      expect(size, `${(size / 1048576).toFixed(2)} MB`).toBeLessThan(LIMIT);
    });
});
