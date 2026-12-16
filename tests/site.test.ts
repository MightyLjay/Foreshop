import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { draftFrom } from "@/insight/draft";
import { kindOf } from "@/insight/kinds";
import { showsPlan } from "@/state/display";
import { spreadOut } from "@/ui/apart";
import { clearLocal, keepTested, moveToAccount, readLocal, readTested, saveLocal } from "@/ui/local";

describe("what search engines may read", () => {
  it("lists the public pages and keeps private ones out", () => {
    const rules = [robots().rules].flat()[0]!;
    for (const path of ["/shop/", "/shops", "/account", "/report/", "/invite/", "/api/"])
      expect(rules.disallow).toContain(path);
    for (const { url } of sitemap())
      expect([rules.disallow].flat().some((p) => new URL(url).pathname.startsWith(p!))).toBe(false);
  });
});

describe("3D street or floor plan", () => {
  const able = { chosen: null, can3d: true, broken: false } as const;
  it("shows the floor plan only when it was asked for or 3D cannot work", () => {
    expect(showsPlan(able)).toBe(false);
    expect(showsPlan({ ...able, can3d: null })).toBe(false);
    expect(showsPlan({ ...able, chosen: "plan" })).toBe(true);
    expect(showsPlan({ ...able, can3d: false, chosen: "3d" })).toBe(true);
    expect(showsPlan({ ...able, broken: true })).toBe(true);
  });
});

describe("marks on the timeline", () => {
  it("move apart only when they are too close, and stay in order", () => {
    expect(spreadOut([0.1, 0.5, 0.9], 0.05)).toEqual([0.1, 0.5, 0.9]);
    const tight = spreadOut([0.3, 0.31, 0.315, 0.9], 0.05);
    for (let i = 1; i < tight.length; i++) expect(tight[i]! - tight[i - 1]!).toBeGreaterThan(0.05 - 1e-9);
    expect((tight[0]! + tight[1]! + tight[2]!) / 3).toBeCloseTo((0.3 + 0.31 + 0.315) / 3);
    expect(spreadOut([0, 0.001], 0.06)).toEqual([0, 0.06]);
    expect(spreadOut([], 0.05)).toEqual([]);
  });
});

describe("a guest's shop", () => {
  const draft = draftFrom(kindOf("cafe")),
    changes = [{ type: "price", product: "all", percent: 5 }] as const;
  const sent: [string, unknown][] = [];
  let failing = "";
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      sent.push([url, JSON.parse(init.body)]);
      return failing && url.endsWith(failing)
        ? Response.json({ error: "No" }, { status: 500 })
        : Response.json({ id: "s1" });
    });
    sent.length = 0;
    failing = "";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("moves to the account together with the decision that was on screen", async () => {
    saveLocal(draft);
    keepTested("Raise all prices by 5%", [...changes]);
    expect(await moveToAccount()).toBe("/shop/s1/decisions");
    expect(sent.map(([url]) => url)).toEqual(["/api/shops", "/api/shops/s1/decisions"]);
    expect(sent[1]![1]).toEqual({ question: "Raise all prices by 5%", changes });
    expect(readLocal()).toBeNull();
    expect(readTested()).toBeNull();
  });
  it("stays in the browser when the account could not take it", async () => {
    saveLocal(draft);
    keepTested("x", [...changes]);
    failing = "/api/shops";
    await expect(moveToAccount()).rejects.toThrow("No");
    expect(readLocal()).not.toBeNull();
    expect(readTested()).not.toBeNull();
  });
  it("still opens the saved shop when only the decision was refused", async () => {
    saveLocal(draft);
    keepTested("x", [...changes]);
    failing = "/decisions";
    expect(await moveToAccount()).toBe("/shop/s1");
  });
  it("keeps a decision made with many sliders, whose description is long", () => {
    keepTested("Raise all prices by 10%. ".repeat(20), [...changes]);
    expect(readTested()).not.toBeNull();
  });
  it("drops the decision when another shop takes the place of the one it was tested in", () => {
    keepTested("x", [...changes]);
    saveLocal(draft);
    expect(readTested()).toBeNull();
  });
  it("forgets an old decision when nothing is being tested, and ignores damaged data", () => {
    keepTested("x", [...changes]);
    keepTested("", []);
    expect(readTested()).toBeNull();
    localStorage.setItem("foreshop.decision", '{"question":"x","changes":[{"type":"explode"}]}');
    expect(readTested()).toBeNull();
    clearLocal();
  });
});
