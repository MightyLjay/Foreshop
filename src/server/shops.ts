import { and, asc, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { simulateInTurns, TYPICAL_PRICE_SENSITIVITY, type Change } from "@/engine";
import { describeAll, explain } from "@/insight";
import { toBusiness, type Draft } from "@/insight/draft";
import { checkReality, spreadFor, type Actual } from "@/insight/reality";
import { checkChanges } from "@/ask/schema";
import { secret } from "./auth";
import type { Db } from "./db";
import { Refused } from "./http";
import { allow } from "./limits";
import { decisions, invites, members, reports, shops, users, type Role } from "./schema";

const MAX_SHOPS = 20,
  MAX_DECISIONS = 200;
const missing = () => new Refused(404, "That could not be found, or you do not have access to it");
const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

/** Every read and write of a shop passes through here. A stranger gets the same answer as for a shop that does not exist. */
export async function shopFor(d: Db, userId: string, shopId: string, need: Role = "viewer") {
  if (!isId(shopId)) throw missing();
  const [row] = await d
    .select({ shop: shops, role: members.role })
    .from(shops)
    .innerJoin(members, and(eq(members.shopId, shops.id), eq(members.userId, userId)))
    .where(eq(shops.id, shopId))
    .limit(1);
  if (!row) throw missing();
  if (need === "owner" && row.role !== "owner") throw new Refused(403, "Only an owner of this shop can do that");
  return row;
}
const withBelief = (business: ReturnType<typeof toBusiness>, belief: { mean: number } | null) => ({
  ...business,
  priceSensitivity: belief?.mean ?? TYPICAL_PRICE_SENSITIVITY,
});
/**
 * Saving a shop or a test runs the simulator on the server. Free hosting allows only a few hours of server
 * time a month, so each person gets a fair daily share and the whole site has a daily ceiling.
 */
const PER_PERSON = 60;
const PER_SITE = Math.max(1, Number(process.env.SAVES_DAILY_LIMIT) || 200);
const fair = async (d: Db, userId: string) => {
  if (!(await allow(d, `work:${userId}`, PER_PERSON)))
    throw new Refused(429, "You have saved a lot today. Try again tomorrow.");
  if (!(await allow(d, "work:site", PER_SITE)))
    throw new Refused(429, "Foreshop has saved as much as it can for today. Try again tomorrow.");
};
/** Open invitation links a shop can have at once. */
const OPEN_INVITES = 20;

export async function listShops(d: Db, userId: string) {
  return d
    .select({
      id: shops.id,
      name: shops.name,
      role: members.role,
      updatedAt: shops.updatedAt,
      kind: sql<string>`${shops.business}->>'kind'`,
      decisions: sql<number>`(select count(*)::int from decisions where decisions.shop_id = shops.id)`,
    })
    .from(members)
    .innerJoin(shops, eq(shops.id, members.shopId))
    .where(eq(members.userId, userId))
    .orderBy(desc(shops.updatedAt));
}
export async function createShop(d: Db, userId: string, draft: Draft): Promise<string> {
  const mine = await d
    .select({ id: members.shopId })
    .from(members)
    .where(and(eq(members.userId, userId), eq(members.role, "owner")));
  await fair(d, userId);
  if (mine.length >= MAX_SHOPS)
    throw new Refused(409, `You can keep up to ${MAX_SHOPS} shops. Delete one to add another.`);
  return d.transaction(async (t) => {
    const [row] = await t
      .insert(shops)
      .values({ name: draft.name, draft, business: toBusiness(draft), style: draft.style })
      .returning({ id: shops.id });
    await t.insert(members).values({ shopId: row!.id, userId, role: "owner" });
    return row!.id;
  });
}
export async function updateShop(d: Db, userId: string, shopId: string, draft: Draft) {
  const { shop } = await shopFor(d, userId, shopId, "owner");
  await fair(d, userId);
  await d
    .update(shops)
    .set({
      name: draft.name,
      draft,
      business: withBelief(toBusiness(draft), shop.priceBelief),
      style: draft.style,
      updatedAt: new Date(),
    })
    .where(eq(shops.id, shopId));
}
export async function deleteShop(d: Db, userId: string, shopId: string) {
  await shopFor(d, userId, shopId, "owner");
  await d.delete(shops).where(eq(shops.id, shopId));
}

/* Decisions. The server runs the test again, so a saved result is always one the engine produced. */

export async function saveDecision(
  d: Db,
  userId: string,
  shopId: string,
  question: string,
  changes: Change[],
): Promise<string> {
  const { shop } = await shopFor(d, userId, shopId, "owner");
  await fair(d, userId);
  const checked = checkChanges(shop.business, changes);
  if ("problem" in checked) throw new Refused(400, checked.problem);
  const [n] = await d
    .select({ n: sql<number>`count(*)::int` })
    .from(decisions)
    .where(eq(decisions.shopId, shopId));
  if ((n?.n ?? 0) >= MAX_DECISIONS)
    throw new Refused(409, `A shop can keep up to ${MAX_DECISIONS} decisions. Delete an old one first.`);
  const outcome = await simulateInTurns(
    shop.business,
    { title: "", changes: checked.changes },
    { spread: spreadFor(shop.priceBelief) },
  );
  const [row] = await d
    .insert(decisions)
    .values({
      shopId,
      question: question.trim() || describeAll(shop.business, checked.changes),
      changes: checked.changes,
      business: shop.business,
      outcome,
      explanation: explain(outcome, shop.business, checked.changes),
      createdBy: userId,
    })
    .returning({ id: decisions.id });
  return row!.id;
}
async function decisionFor(d: Db, userId: string, id: string, need: Role) {
  if (!isId(id)) throw missing();
  const [row] = await d.select().from(decisions).where(eq(decisions.id, id)).limit(1);
  if (!row) throw missing();
  return { decision: row, ...(await shopFor(d, userId, row.shopId, need)) };
}
export async function listDecisions(d: Db, userId: string, shopId: string) {
  await shopFor(d, userId, shopId);
  const rows = await d
    .select({ d: decisions, report: reports.token, by: users.name })
    .from(decisions)
    .leftJoin(reports, eq(reports.decisionId, decisions.id))
    .leftJoin(users, eq(users.id, decisions.createdBy))
    .where(eq(decisions.shopId, shopId))
    .orderBy(desc(decisions.createdAt));
  return rows.map((r) => ({ ...r.d, report: r.report, by: r.by }));
}
/**
 * Works out again what the shop has learned, from every checked decision in order. Correcting or
 * deleting one therefore removes its effect completely, and no evidence counts twice.
 */
async function relearn(t: Pick<Db, "select" | "update">, shopId: string, id?: string) {
  // The lock makes two owners saving at the same moment take turns.
  const [shop] = await t.select({ business: shops.business }).from(shops).where(eq(shops.id, shopId)).for("update");
  const all = await t.select().from(decisions).where(eq(decisions.shopId, shopId)).orderBy(asc(decisions.createdAt));
  let belief: ReturnType<typeof checkReality>["belief"] = null;
  let mine: ReturnType<typeof checkReality> | null = null;
  for (const x of all)
    if (x.actual) {
      const check = checkReality(x.business, x.changes, x.outcome, x.actual, belief);
      if (x.id === id) mine = check;
      belief = check.belief ?? belief;
    }
  await t
    .update(shops)
    .set({ priceBelief: belief, business: withBelief(shop!.business, belief) })
    .where(eq(shops.id, shopId));
  return mine;
}
export async function deleteDecision(d: Db, userId: string, id: string) {
  const { decision } = await decisionFor(d, userId, id, "owner");
  await d.transaction(async (t) => {
    await t.delete(decisions).where(eq(decisions.id, id));
    if (decision.actual) await relearn(t, decision.shopId);
  });
}

/** Records what really happened, or forgets it when given nothing. */
export async function recordActual(d: Db, userId: string, id: string, actual: Omit<Actual, "checkedAt"> | null) {
  const { decision } = await decisionFor(d, userId, id, "owner");
  return d.transaction(async (t) => {
    await t
      .update(decisions)
      .set({ actual: actual ? { ...actual, checkedAt: new Date().toISOString() } : null })
      .where(eq(decisions.id, id));
    return relearn(t, decision.shopId, id);
  });
}

/* Walk-in reports */

export async function shareReport(d: Db, userId: string, decisionId: string): Promise<string> {
  await decisionFor(d, userId, decisionId, "owner");
  await d.insert(reports).values({ token: secret(), decisionId }).onConflictDoNothing();
  const [row] = await d
    .select({ token: reports.token })
    .from(reports)
    .where(eq(reports.decisionId, decisionId))
    .limit(1);
  return row!.token;
}
export async function stopSharing(d: Db, userId: string, decisionId: string) {
  await decisionFor(d, userId, decisionId, "owner");
  await d.delete(reports).where(eq(reports.decisionId, decisionId));
}
export async function readReport(d: Db, token: string) {
  const [row] = await d
    .select({ d: decisions, style: shops.style })
    .from(reports)
    .innerJoin(decisions, eq(decisions.id, reports.decisionId))
    .innerJoin(shops, eq(shops.id, decisions.shopId))
    .where(eq(reports.token, token))
    .limit(1);
  if (!row) return null;
  const { question, changes, business, outcome, explanation, actual, createdAt } = row.d;
  return { question, changes, business, outcome, explanation, actual, createdAt, style: row.style };
}

/* People */

export async function listPeople(d: Db, userId: string, shopId: string) {
  await shopFor(d, userId, shopId);
  return d
    .select({ id: users.id, name: users.name, role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.shopId, shopId))
    .orderBy(asc(users.createdAt));
}
export async function invite(d: Db, userId: string, shopId: string, role: Role): Promise<string> {
  await shopFor(d, userId, shopId, "owner");
  // Links that ran out are no use to anyone. Live ones are capped, so a loop cannot fill the database.
  await d.delete(invites).where(and(eq(invites.shopId, shopId), lt(invites.expiresAt, new Date())));
  const [open] = await d
    .select({ n: sql<number>`count(*)::int` })
    .from(invites)
    .where(and(eq(invites.shopId, shopId), isNull(invites.usedAt)));
  if ((open?.n ?? 0) >= OPEN_INVITES)
    throw new Refused(409, `A shop can have ${OPEN_INVITES} unused invitations at once. Wait for some to be used.`);
  const token = secret();
  await d.insert(invites).values({ token, shopId, role, expiresAt: new Date(Date.now() + 7 * 864e5) });
  return token;
}
const usable = (token: string) =>
  and(eq(invites.token, token), isNull(invites.usedAt), gt(invites.expiresAt, new Date()));
export async function readInvite(d: Db, token: string) {
  const [row] = await d
    .select({ role: invites.role, shop: shops.name })
    .from(invites)
    .innerJoin(shops, eq(shops.id, invites.shopId))
    .where(usable(token))
    .limit(1);
  return row ?? null;
}
/** Each link works once. The update itself claims it, so two people cannot use it at the same moment. */
export async function acceptInvite(d: Db, userId: string, token: string): Promise<string> {
  return d.transaction(async (t) => {
    const [used] = await t
      .update(invites)
      .set({ usedAt: new Date() })
      .where(usable(token))
      .returning({ shopId: invites.shopId, role: invites.role });
    if (!used) throw new Refused(410, "This invitation was already used or has expired. Ask for a new link.");
    // Someone who already has access keeps their role, unless the link makes a viewer an owner.
    if (used.role === "owner")
      await t
        .update(members)
        .set({ role: "owner" })
        .where(and(eq(members.shopId, used.shopId), eq(members.userId, userId)));
    await t.insert(members).values({ shopId: used.shopId, userId, role: used.role }).onConflictDoNothing();
    return used.shopId;
  });
}
export async function removePerson(d: Db, userId: string, shopId: string, person: string) {
  // The database ignores capitals in an id, so the checks below must too.
  const personId = person.toLowerCase();
  // Anyone may leave. Only an owner may remove somebody else.
  await shopFor(d, userId, shopId, personId === userId ? "viewer" : "owner");
  await d.transaction(async (t) => {
    // Taken by everything that removes an owner, so two of them can never both leave at once.
    await t.select({ id: shops.id }).from(shops).where(eq(shops.id, shopId)).for("update");
    const owners = await t
      .select({ id: members.userId })
      .from(members)
      .where(and(eq(members.shopId, shopId), eq(members.role, "owner")));
    if (owners.length === 1 && owners[0]!.id === personId)
      throw new Refused(409, "A shop needs at least one owner. Add another owner first, or delete the shop.");
    await t
      .delete(members)
      .where(
        and(
          eq(members.shopId, shopId),
          eq(members.userId, isId(personId) ? personId : "00000000-0000-0000-0000-000000000000"),
        ),
      );
    // Open invitations go too. Otherwise a removed person could use one they had kept and walk back in.
    await t.delete(invites).where(and(eq(invites.shopId, shopId), isNull(invites.usedAt)));
  });
}
