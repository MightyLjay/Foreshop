import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, type Db } from "./db";
import { Refused } from "./http";
import { digest } from "./limits";
import { members, sessions, shops, users } from "./schema";

const COOKIE = "foreshop_session";
const DAYS = 30;
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export interface User {
  id: string;
  name: string;
  email: string;
}

const stretch = (password: string, salt: Buffer) =>
  new Promise<Buffer>((done, fail) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (e, key) => (e ? fail(e) : done(key))),
  );
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await stretch(password, salt)).toString("base64url")}`;
}
const NOBODY = `${Buffer.alloc(16).toString("base64url")}.${Buffer.alloc(32).toString("base64url")}`;
/** Does the same work whether or not the account exists, so timing does not reveal who has one. */
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [salt, key] = (stored ?? NOBODY).split(".").map((p) => Buffer.from(p, "base64url")) as [Buffer, Buffer];
  return timingSafeEqual(await stretch(password, salt), key) && stored !== undefined;
}

export const secret = (bytes = 24) => randomBytes(bytes).toString("base64url");
/** Only a digest is stored, so a copy of the database cannot be used to sign in. */
export async function createSession(d: Db, userId: string): Promise<string> {
  const token = secret(32);
  await d.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await d.insert(sessions).values({ token: digest(token), userId, expiresAt: new Date(Date.now() + DAYS * 864e5) });
  return token;
}
export async function userOf(d: Db, token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const [row] = await d
    .select({ id: users.id, name: users.name, email: users.email })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, digest(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

export async function signInAs(userId: string): Promise<void> {
  const token = await createSession(await db(), userId);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DAYS * 86400,
  });
}
export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await (await db()).delete(sessions).where(eq(sessions.token, digest(token)));
  jar.delete(COOKIE);
}
export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? userOf(await db(), token) : null;
}

/* Changing and closing an account. Both ask for the password again, so an unlocked laptop is not enough. */

async function confirm(d: Db, userId: string, password: string) {
  const [row] = await d.select({ password: users.password }).from(users).where(eq(users.id, userId)).limit(1);
  if (!(await checkPassword(password, row?.password))) throw new Refused(403, "That is not your current password");
}
/** Signs out every other device too, in case the old password was known to somebody else. */
export async function changePassword(
  d: Db,
  userId: string,
  current: string,
  next: string,
  keepToken?: string,
): Promise<void> {
  await confirm(d, userId, current);
  const password = await hashPassword(next);
  await d.transaction(async (t) => {
    await t.update(users).set({ password }).where(eq(users.id, userId));
    await t
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.token, keepToken ? digest(keepToken) : "")));
  });
}
/** Removes the person, and every shop that would be left without an owner. Shops with another owner stay. */
export async function deleteAccount(d: Db, userId: string, password: string): Promise<void> {
  await confirm(d, userId, password);
  await d.transaction(async (t) => {
    const mine = (
      await t
        .select({ id: members.shopId })
        .from(members)
        .where(and(eq(members.userId, userId), eq(members.role, "owner")))
    ).map((m) => m.id);
    if (mine.length) {
      // Two owners leaving at the same moment take turns, so the second one sees that nobody else is left.
      await t.select({ id: shops.id }).from(shops).where(inArray(shops.id, mine)).orderBy(shops.id).for("update");
      const shared = await t
        .select({ id: members.shopId })
        .from(members)
        .where(and(inArray(members.shopId, mine), eq(members.role, "owner"), ne(members.userId, userId)));
      const alone = mine.filter((id) => !shared.some((x) => x.id === id));
      if (alone.length) await t.delete(shops).where(inArray(shops.id, alone));
    }
    await t.delete(users).where(eq(users.id, userId));
  });
}
/** The session this browser is using, so changing a password does not sign it out. */
export const currentToken = async () => (await cookies()).get(COOKIE)?.value;
