import { createHash, randomBytes } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import type { Db } from "./db";
import { usage } from "./schema";

export const digest = (text: string) => createHash("sha256").update(text).digest("base64url");
/** A secret only this installation knows. Without it, anyone could hash every address and compare. */
const salt = () =>
  process.env.VISITOR_SALT || process.env.DATABASE_URL || (fallback ??= randomBytes(24).toString("base64url"));
let fallback: string | undefined;

/**
 * Visitors are counted under a one-way code that changes daily, so no address is ever stored.
 * The last address is the one our own host saw. Earlier ones are whatever the visitor claimed.
 */
export function visitorKey(request: Request): string {
  const address = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
  return digest(`${address}|${new Date().toISOString().slice(0, 10)}|${salt()}`).slice(0, 22);
}

/** Counts one use and says whether it is still within today's limit. */
export async function allow(db: Db, bucket: string, limit: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const [row] = await db
    .insert(usage)
    .values({ bucket, day, count: 1 })
    .onConflictDoUpdate({ target: [usage.bucket, usage.day], set: { count: sql`${usage.count} + 1` } })
    .returning({ count: usage.count });
  const count = row?.count ?? 1;
  // Yesterday's counts have no use, so the first visit of a new bucket sometimes clears them.
  if (count === 1 && Math.random() < 0.05) await db.delete(usage).where(lt(usage.day, day));
  return count <= limit;
}
