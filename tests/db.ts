import { randomBytes } from "node:crypto";
import { openDb, type Db } from "@/server/db";

/** The Postgres server to test against. Without one, every test file gets its own Postgres in memory. */
export const SERVER = process.env.TEST_DATABASE_URL;

/** Makes an empty database on the test server, so test files never see each other's data. */
export async function emptyDatabase(): Promise<string> {
  const { default: postgres } = await import("postgres");
  const admin = postgres(SERVER!, { max: 1 }),
    name = `foreshop_${randomBytes(6).toString("hex")}`;
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const url = new URL(SERVER!);
  url.pathname = `/${name}`;
  return url.href;
}
export const testDb = async (): Promise<Db> => (SERVER ? openDb(await emptyDatabase()) : openDb("", null));
