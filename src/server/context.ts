import type { Context } from "./ai";
import { db } from "./db";
import { gemini } from "./gemini";
import { visitorKey } from "./limits";

export async function aiContext(request: Request): Promise<Context> {
  return { db: await db(), model: gemini(), visitor: visitorKey(request) };
}
