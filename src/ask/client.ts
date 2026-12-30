import type { Business, Change, Outcome } from "@/engine";
import type { Explanation } from "@/insight";
import { plainReply, type Line, type Scene } from "./characters";
import { parseQuestion, type Reading } from "./parse";

async function post<T>(url: string, body: unknown): Promise<T | null> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Reads a question. The server uses AI when it can. If the server cannot be reached, the rules run right here. */
export const askQuestion = async (text: string, b: Business): Promise<Reading> =>
  (await post<Reading>("/api/ai/ask", { text, business: b })) ?? parseQuestion(text, b);

/** A better-worded explanation, or null to keep the one already shown. */
export async function explainBetter(b: Business, changes: Change[], o: Outcome): Promise<Explanation | null> {
  const { before, after, profitChange, revenueChange, servedChange, chanceBetter, futures, rival } = o;
  const e = await post<Explanation>("/api/ai/explain", {
    business: b,
    changes,
    outcome: { before, after, profitChange, revenueChange, servedChange, chanceBetter, futures, rival },
  });
  return e?.source === "model" ? e : null;
}

export async function talkTo(scene: Scene, history: Line[], message: string): Promise<string> {
  const r = await post<{ reply: string }>("/api/ai/talk", { scene, history, message });
  return r?.reply ?? plainReply(scene, message);
}
