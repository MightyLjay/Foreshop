import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { MIGRATIONS } from "./migrations";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
interface Raw {
  run: (sql: string) => Promise<unknown>;
  rows: (sql: string) => Promise<{ id: string }[]>;
}

/** Runs inside one transaction. The lock makes servers that start at the same moment take turns, and a failed step leaves nothing behind. */
async function migrate(raw: Raw) {
  await raw.run("select pg_advisory_xact_lock(81220417)");
  await raw.run(
    "create table if not exists _migrations (id text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set((await raw.rows("select id from _migrations")).map((r) => r.id));
  for (const m of MIGRATIONS)
    if (!done.has(m.id)) await raw.run(`${m.sql} insert into _migrations (id) values ('${m.id}');`);
}

/**
 * Real Postgres either way. With DATABASE_URL it connects to a server. Without one it runs
 * Postgres inside the app and keeps the data in .data, so the project starts with no setup.
 */
export async function openDb(
  url = process.env.DATABASE_URL,
  folder: string | null = process.env.DATA_FOLDER || path.join(process.cwd(), ".data", "db"),
): Promise<Db> {
  if (url) {
    const [{ default: postgres }, { drizzle }] = await Promise.all([
      import("postgres"),
      import("drizzle-orm/postgres-js"),
    ]);
    const sql = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
    await sql.begin((t) =>
      migrate({ run: (q) => t.unsafe(q), rows: async (q) => (await t.unsafe(q)) as unknown as { id: string }[] }),
    );
    return drizzle(sql, { schema }) as unknown as Db;
  }
  // A host whose disk is read-only or thrown away, such as Vercel, would lose every account. It needs a server.
  if (process.env.VERCEL)
    throw new Error("DATABASE_URL is not set. Add a Postgres address to the host's environment variables.");
  const [{ PGlite }, { drizzle }] = await Promise.all([import("@electric-sql/pglite"), import("drizzle-orm/pglite")]);
  if (folder) mkdirSync(folder, { recursive: true });
  const lite = folder ? new PGlite(folder) : new PGlite();
  await lite.transaction((t) =>
    migrate({ run: (q) => t.exec(q), rows: async (q) => (await t.query<{ id: string }>(q)).rows }),
  );
  return drizzle(lite, { schema }) as unknown as Db;
}

// Development reloads modules often. One connection must survive those reloads.
const kept = globalThis as unknown as { foreshopDb?: Promise<Db> };
export function db(): Promise<Db> {
  kept.foreshopDb ??= openDb().catch((e) => {
    kept.foreshopDb = undefined;
    throw e;
  });
  return kept.foreshopDb;
}
