import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "./db";
import { usage } from "./schema";

export const digest = (text: string) => createHash("sha256").update(text).digest("base64url");
/** Visitors are counted under a one-way code that changes daily, so no address is ever stored. */
export function visitorKey(request: Request): string {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return digest(`${address}|${new Date().toISOString().slice(0, 10)}|${process.env.VISITOR_SALT ?? "foreshop"}`).slice(0, 22);
}

/** Counts one use and says whether it is still within today's limit. */
export async function allow(db: Db, bucket: string, limit: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const [row] = await db.insert(usage).values({ bucket, day, count: 1 })
    .onConflictDoUpdate({ target: [usage.bucket, usage.day], set: { count: sql`${usage.count} + 1` } }).returning({ count: usage.count });
  return (row?.count ?? 1) <= limit;
}
