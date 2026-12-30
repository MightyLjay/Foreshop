import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { DEFAULT_SPREAD, simulate, type Change } from "@/engine";
import { draftFrom, toBusiness } from "@/insight/draft";
import { kindOf } from "@/insight/kinds";
import { beliefText, checkReality, FIRST_BELIEF, spreadFor } from "@/insight/reality";
import { changePassword, checkPassword, createSession, deleteAccount, hashPassword, userOf } from "@/server/auth";
import { openDb, type Db } from "@/server/db";
import { emptyDatabase, SERVER, testDb } from "./db";
import { designShop } from "@/server/design";
import { Refused, route } from "@/server/http";
import { allow, visitorKey } from "@/server/limits";
import { members, sessions, shops, users } from "@/server/schema";
import { safePath } from "@/ui/path";
import {
  acceptInvite,
  createShop,
  deleteDecision,
  deleteShop,
  invite,
  listDecisions,
  listPeople,
  listShops,
  readInvite,
  readReport,
  recordActual,
  removePerson,
  saveDecision,
  shareReport,
  shopFor,
  stopSharing,
  updateShop,
} from "@/server/shops";

const draft = draftFrom(kindOf("cafe"));
const raise: Change[] = [{ type: "price", product: "all", percent: 10 }];
let d: Db, owner: string, viewer: string, stranger: string, shop: string;
const person = async (name: string) =>
  (
    await d
      .insert(users)
      .values({ name, email: `${name}@example.test`, password: "x" })
      .returning({ id: users.id })
  )[0]!.id;
beforeAll(async () => {
  d = await testDb();
  owner = await person("owner");
  viewer = await person("viewer");
  stranger = await person("stranger");
  shop = await createShop(d, owner, draft);
  await acceptInvite(d, viewer, await invite(d, owner, shop, "viewer"));
});

describe("passwords and sessions", () => {
  it("accepts only the right password and never stores it", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored).not.toContain("correct");
    expect(await checkPassword("correct horse battery", stored)).toBe(true);
    expect(await checkPassword("correct horse batterz", stored)).toBe(false);
    expect(await checkPassword("anything", undefined)).toBe(false);
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });
  it("keeps only a digest of the session and respects its end", async () => {
    const token = await createSession(d, owner);
    expect((await userOf(d, token))?.id).toBe(owner);
    expect(await userOf(d, "made-up")).toBeNull();
    const rows = await d.select().from(sessions).where(eq(sessions.userId, owner));
    expect(rows.some((r) => r.token === token)).toBe(false);
    await d
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(sessions.userId, owner));
    expect(await userOf(d, token)).toBeNull();
  });
});

describe("changing and closing an account", () => {
  const account = async (name: string, password: string) =>
    (
      await d
        .insert(users)
        .values({ name, email: `${name}@example.test`, password: await hashPassword(password) })
        .returning({ id: users.id })
    )[0]!.id;

  it("changes a password only with the old one, and signs out every other device", async () => {
    const id = await account("changer", "the old password");
    const here = await createSession(d, id),
      elsewhere = await createSession(d, id);
    await expect(changePassword(d, id, "a wrong guess", "the new password", here)).rejects.toMatchObject({
      status: 403,
    });
    expect(await userOf(d, elsewhere)).not.toBeNull();
    await changePassword(d, id, "the old password", "the new password", here);
    expect(await userOf(d, here)).not.toBeNull();
    expect(await userOf(d, elsewhere)).toBeNull();
    const [row] = await d.select().from(users).where(eq(users.id, id));
    expect(await checkPassword("the new password", row!.password)).toBe(true);
    expect(await checkPassword("the old password", row!.password)).toBe(false);
  });
  it("deletes the account and its shops, but leaves shops that somebody else owns too", async () => {
    const id = await account("leaver", "goodbye for now"),
      friend = await person("partner");
    const alone = await createShop(d, id, draft),
      together = await createShop(d, id, draft);
    await saveDecision(d, id, together, "", raise);
    await acceptInvite(d, friend, await invite(d, id, together, "owner"));
    await expect(deleteAccount(d, id, "not the password")).rejects.toMatchObject({ status: 403 });
    const token = await createSession(d, id);
    await deleteAccount(d, id, "goodbye for now");
    expect(await userOf(d, token)).toBeNull();
    expect(await d.select().from(users).where(eq(users.id, id))).toEqual([]);
    expect(await d.select().from(shops).where(eq(shops.id, alone))).toEqual([]);
    expect(await d.select().from(members).where(eq(members.userId, id))).toEqual([]);
    expect(await listDecisions(d, friend, together)).toHaveLength(1);
  });
  it("never leaves a shop without an owner when both of its owners go at the same moment", async () => {
    const one = await account("one", "goodbye for now"),
      two = await account("two", "goodbye for now");
    const shared = await createShop(d, one, draft);
    await acceptInvite(d, two, await invite(d, one, shared, "owner"));
    await acceptInvite(d, stranger, await invite(d, one, shared, "viewer"));
    await Promise.all([one, two].map((id) => deleteAccount(d, id, "goodbye for now")));
    expect(await d.select().from(shops).where(eq(shops.id, shared))).toEqual([]);
    expect(await d.select().from(members).where(eq(members.shopId, shared))).toEqual([]);
  });
});

describe.runIf(SERVER)("on a Postgres server", () => {
  it("sets up the database once when several servers start together", async () => {
    const url = await emptyDatabase();
    const all = await Promise.all([openDb(url), openDb(url), openDb(url)]);
    for (const x of all) expect(await x.select().from(shops)).toEqual([]);
  });
});

describe("who can do what", () => {
  it("hides a shop from strangers as if it did not exist", async () => {
    const id = await saveDecision(d, owner, shop, "", raise);
    for (const attempt of [
      () => shopFor(d, stranger, shop),
      () => listDecisions(d, stranger, shop),
      () => listPeople(d, stranger, shop),
      () => updateShop(d, stranger, shop, draft),
      () => deleteShop(d, stranger, shop),
      () => saveDecision(d, stranger, shop, "", raise),
      () => deleteDecision(d, stranger, id),
      () => shareReport(d, stranger, id),
      () => invite(d, stranger, shop, "owner"),
      () => recordActual(d, stranger, id, { measure: "customers", before: 1, after: 1, weeks: 1 }),
      () => shopFor(d, owner, "not-an-id"),
      () => shopFor(d, owner, "' or 1=1 --"),
    ])
      await expect(attempt()).rejects.toMatchObject({ status: 404 });
    expect(await listShops(d, stranger)).toEqual([]);
  });
  it("lets viewers look but not touch", async () => {
    const [x] = await listDecisions(d, viewer, shop);
    for (const attempt of [
      () => updateShop(d, viewer, shop, draft),
      () => deleteShop(d, viewer, shop),
      () => saveDecision(d, viewer, shop, "", raise),
      () => invite(d, viewer, shop, "owner"),
      () => shareReport(d, viewer, x!.id),
      () => removePerson(d, viewer, shop, owner),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ status: 403 });
    }
  });
  it("makes a viewer an owner with an owner's link, and never the other way", async () => {
    const shared = await createShop(d, owner, draft);
    const promoted = await person("promoted"),
      kept = await person("kept");
    await acceptInvite(d, promoted, await invite(d, owner, shared, "viewer"));
    await acceptInvite(d, promoted, await invite(d, owner, shared, "owner"));
    await acceptInvite(d, kept, await invite(d, owner, shared, "owner"));
    await acceptInvite(d, kept, await invite(d, owner, shared, "viewer"));
    expect((await shopFor(d, promoted, shared, "owner")).role).toBe("owner");
    expect((await shopFor(d, kept, shared, "owner")).role).toBe("owner");
  });
  it("refuses to start on Vercel without a Postgres address", async () => {
    process.env.VERCEL = "1";
    try {
      await expect(openDb("", null)).rejects.toThrow(/DATABASE_URL/);
    } finally {
      delete process.env.VERCEL;
    }
  });
  it("caps the unused invitations a shop can have", async () => {
    const busy = await createShop(d, owner, draft);
    for (let i = 0; i < 20; i++) await invite(d, owner, busy, "viewer");
    await expect(invite(d, owner, busy, "viewer")).rejects.toMatchObject({ status: 409 });
  });
  it("uses each invitation once, even when two people click together", async () => {
    const a = await person("racer-a"),
      b = await person("racer-b");
    const token = await invite(d, owner, shop, "viewer");
    expect(await readInvite(d, token)).toEqual({ role: "viewer", shop: draft.name });
    const done = await Promise.allSettled([acceptInvite(d, a, token), acceptInvite(d, b, token)]);
    expect(done.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await readInvite(d, token)).toBeNull();
  });
  it("does not let an invitation lower an owner to viewer", async () => {
    await acceptInvite(d, owner, await invite(d, owner, shop, "viewer"));
    expect((await shopFor(d, owner, shop)).role).toBe("owner");
  });
  it("never leaves a shop without an owner", async () => {
    await expect(removePerson(d, owner, shop, owner)).rejects.toMatchObject({ status: 409 });
    await removePerson(d, viewer, shop, viewer);
    await expect(shopFor(d, viewer, shop)).rejects.toMatchObject({ status: 404 });
  });
});

describe("decisions", () => {
  it("are calculated by the server and match the browser's result", async () => {
    const id = await saveDecision(d, owner, shop, "Raise everything", raise);
    const saved = (await listDecisions(d, owner, shop)).find((x) => x.id === id)!;
    const again = simulate(toBusiness(draft), { title: "", changes: raise });
    expect(saved.outcome.profitChange.likely).toBeCloseTo(again.profitChange.likely, 6);
    expect(saved.by).toBe("owner");
  });
  it("keep what a rival answered, so a shared report shows the same", async () => {
    const id = await saveDecision(d, owner, shop, "", [
      { type: "rival", news: "none", price: 0, walk: 0 },
      { type: "price", product: "all", percent: -10 },
    ]);
    const report = await readReport(d, await shareReport(d, owner, id));
    const rival = report!.outcome.rival!;
    expect(rival.choices.map((c) => c.kind)).toContain(rival.answer);
    expect(rival.answer === "nothing").toBe(rival.first === undefined);
    await stopSharing(d, owner, id);
  });
  it("refuse changes the shop cannot make", async () => {
    await expect(
      saveDecision(d, owner, shop, "", [{ type: "price", product: "pizza", percent: 5 }]),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("can be shared, and unshared for good", async () => {
    const id = await saveDecision(d, owner, shop, "", raise);
    const token = await shareReport(d, owner, id);
    expect(await shareReport(d, owner, id)).toBe(token);
    const report = await readReport(d, token);
    expect(report?.question).toBe("Raise all prices by 10%");
    expect(JSON.stringify(report)).not.toContain("example.test");
    await stopSharing(d, owner, id);
    expect(await readReport(d, token)).toBeNull();
    expect(await shareReport(d, owner, id)).not.toBe(token);
  });
});

describe("the reality check", () => {
  const b = toBusiness(draft);
  const outcome = simulate(b, { title: "", changes: raise }, { futures: 60 });
  const seen = (after: number, weeks = 6) =>
    checkReality(b, raise, outcome, { measure: "customers", before: 1000, after, weeks, checkedAt: "" }, null);

  it("learns in the direction of the evidence", () => {
    expect(seen(800).belief!.mean).toBeGreaterThan(FIRST_BELIEF.mean);
    expect(seen(990).belief!.mean).toBeLessThan(FIRST_BELIEF.mean);
    expect(seen(800).belief!.spread).toBeLessThan(FIRST_BELIEF.spread);
  });
  it("leaves the belief where it was when the prediction came true", () => {
    const busy = toBusiness({
      ...draftFrom(kindOf("bakery")),
      staff: { ...draftFrom(kindOf("bakery")).staff, count: 1 },
    });
    for (const shop of [b, busy])
      for (const percent of [12, -12]) {
        const c: Change[] = [{ type: "price", product: "all", percent }],
          o = simulate(shop, { title: "", changes: c }, { futures: 60 });
        for (const [measure, before, change] of [
          ["customers", o.before.served, o.servedChange.likely],
          ["sales", o.before.revenue, o.revenueChange.likely],
        ] as const) {
          const got = checkReality(
            shop,
            c,
            o,
            { measure, before, after: before + change, weeks: 8, checkedAt: "" },
            null,
          );
          if (got.belief)
            expect(got.belief.mean, `${shop.kind} ${percent} ${measure}`).toBeCloseTo(FIRST_BELIEF.mean, 6);
          expect(got.inside).toBe(true);
        }
      }
  });
  it("never sums up the opposite of what a check just said", () => {
    for (let after = 700; after <= 1100; after += 10) {
      const c = seen(after);
      expect(/support/.test(beliefText(c.belief!)), `${after}`).toBe(/about as expected/.test(c.text));
    }
    expect(beliefText({ mean: 0.8, spread: 0.2 })).toBe(
      "From your results, a 10% price rise loses about 8% of customers here. Foreshop first assumed 12%.",
    );
  });
  it("trusts long checks more than short ones", () => {
    const moved = (weeks: number) => Math.abs(seen(800, weeks).belief!.mean - FIRST_BELIEF.mean);
    expect(moved(12)).toBeGreaterThan(moved(1));
  });
  it("says plainly when the prediction missed", () => {
    expect(seen(920).inside).toBe(true);
    expect(seen(500).inside).toBe(false);
    const c = seen(920);
    expect(c.expected.low).toBeLessThan(c.predicted.low);
    expect(c.expected.high).toBeGreaterThan(c.predicted.high);
  });
  it("does not learn about prices from a decision that was not about prices", () => {
    const staff: Change[] = [{ type: "staff", count: 3 }];
    expect(
      checkReality(
        b,
        staff,
        simulate(b, { title: "", changes: staff }, { futures: 20 }),
        { measure: "sales", before: 10, after: 11, weeks: 4, checkedAt: "" },
        null,
      ).belief,
    ).toBeNull();
  });
  it("changes the shop's next prediction, and undoing it puts everything back", async () => {
    const mine = await createShop(d, owner, draft);
    const start = (await shopFor(d, owner, mine)).shop.business.priceSensitivity;
    const id = await saveDecision(d, owner, mine, "", raise);
    await recordActual(d, owner, id, { measure: "customers", before: 1000, after: 760, weeks: 8 });
    const after = (await shopFor(d, owner, mine)).shop;
    expect(after.business.priceSensitivity).toBeGreaterThan(start);
    expect(spreadFor(after.priceBelief).price).toBeLessThan(DEFAULT_SPREAD.price);
    // Typing the same evidence twice must not count twice.
    await recordActual(d, owner, id, { measure: "customers", before: 1000, after: 760, weeks: 8 });
    expect((await shopFor(d, owner, mine)).shop.business.priceSensitivity).toBeCloseTo(
      after.business.priceSensitivity,
      9,
    );
    // Editing the shop keeps what it has learned.
    await updateShop(d, owner, mine, { ...draft, name: "Renamed" });
    expect((await shopFor(d, owner, mine)).shop.business.priceSensitivity).toBeCloseTo(
      after.business.priceSensitivity,
      9,
    );
    await recordActual(d, owner, id, null);
    expect((await d.select().from(shops).where(eq(shops.id, mine)))[0]!.priceBelief).toBeNull();
    expect((await shopFor(d, owner, mine)).shop.business.priceSensitivity).toBe(start);
    // Deleting a checked decision takes its lesson with it.
    await recordActual(d, owner, id, { measure: "customers", before: 1000, after: 760, weeks: 8 });
    await deleteDecision(d, owner, id);
    expect((await shopFor(d, owner, mine)).shop.business.priceSensitivity).toBe(start);
  });
});

describe("holding the door", () => {
  it("does not let a removed owner back in with an invitation they kept", async () => {
    const [second, friend] = [await person("second"), await person("friend")];
    const mine = await createShop(d, owner, draft);
    await acceptInvite(d, second, await invite(d, owner, mine, "owner"));
    const kept = await invite(d, second, mine, "owner");
    // Capitals in the id must not slip past the checks either.
    await removePerson(d, owner, mine, second.toUpperCase());
    await expect(shopFor(d, second, mine)).rejects.toMatchObject({ status: 404 });
    await expect(acceptInvite(d, friend, kept)).rejects.toBeInstanceOf(Refused);
    await expect(removePerson(d, owner, mine, owner.toUpperCase())).rejects.toMatchObject({ status: 409 });
  });
  it("reads only small requests from its own pages", async () => {
    const post = route(z.object({ a: z.string() }), async (x) => x);
    const send = (body: BodyInit, headers: Record<string, string> = {}) =>
      post(
        new Request("http://shop.test/api", {
          method: "POST",
          body,
          headers: { host: "shop.test", ...headers },
          duplex: "half",
        } as RequestInit),
        { params: Promise.resolve({}) },
      );
    expect((await send('{"a":"b"}')).status).toBe(200);
    expect((await send("{")).status).toBe(400);
    expect((await send('{"a":"b"}', { origin: "http://elsewhere.test" })).status).toBe(403);
    // Sent in pieces without saying how long it is.
    let sent = 0;
    const endless = new ReadableStream({
      pull(c) {
        sent++;
        c.enqueue(new TextEncoder().encode("x".repeat(50_000)));
      },
    });
    expect((await send(endless)).status).toBe(413);
    expect(sent).toBeLessThan(20);
  });
  it("counts visitors by the address our host saw, not one they made up", () => {
    const from = (forwarded: string) =>
      visitorKey(new Request("http://shop.test", { headers: { "x-forwarded-for": forwarded } }));
    expect(from("1.1.1.1, 9.9.9.9")).toBe(from("2.2.2.2, 9.9.9.9"));
    expect(from("1.1.1.1, 9.9.9.9")).not.toBe(from("1.1.1.1, 8.8.8.8"));
    expect(from("9.9.9.9")).not.toContain("9.9.9.9");
  });
  it("only ever sends people to its own pages", () => {
    expect(safePath("/shop/1?a=b")).toBe("/shop/1?a=b");
    for (const bad of [
      null,
      "",
      "//evil.test",
      "/\\evil.test",
      "/\t/evil.test",
      "/\n/evil.test",
      "https://evil.test",
      "javascript:alert(1)",
    ])
      expect(safePath(bad)).toBe("/shops");
  });
});

describe("limits and design", () => {
  it("counts uses a day", async () => {
    const got = [];
    for (let i = 0; i < 4; i++) got.push(await allow(d, "test-bucket", 3));
    expect(got).toEqual([true, true, true, false]);
  });
  const design = (reply: unknown) =>
    designShop(
      { db: d, visitor: `v${Math.random()}`, model: { name: `m${Math.random()}`, ask: async () => reply } },
      "a bakery called Crumb",
      "$",
    );
  const good = {
    kind: "bakery",
    name: "Crumb",
    currency: "£",
    customersPerDay: 90,
    products: [{ name: "Rye", price: 4, unitCost: 9, popularity: 30, serveSeconds: 20, preparedPerDay: 40 }],
    staffCount: 2,
    opens: 7,
    closes: 14,
    closedDays: [1],
    wallColor: "javascript:alert(1)",
  };
  it("uses a sensible AI design and repairs small slips", async () => {
    const { draft: x, source } = await design(good);
    expect(source).toBe("model");
    expect(x).toMatchObject({ name: "Crumb", currency: "£", customersPerDay: 90 });
    expect(x.products[0]!.unitCost).toBeLessThan(4);
    expect(x.open[1]).toBeNull();
    expect(x.style.wallTint).toMatch(/^#/);
  });
  it("keeps an enormous guess within what a small shop can be", async () => {
    expect((await design({ ...good, customersPerDay: 50_000 })).draft.customersPerDay).toBe(1000);
  });
  it("falls back to the built-in builder for anything broken", async () => {
    for (const bad of [
      null,
      "shop",
      { ...good, kind: "casino" },
      { ...good, opens: 20, closes: 4 },
      { ...good, products: [] },
      { ...good, staffCount: -3 },
    ]) {
      expect(await design(bad)).toMatchObject({ source: "rules", draft: { name: "Crumb", kind: "bakery" } });
    }
  });
});
