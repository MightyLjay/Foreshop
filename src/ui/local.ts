import { z } from "zod";
import { changesSchema, LONGEST_QUESTION } from "@/ask/schema";
import type { Change } from "@/engine";
import { draftSchema, type Draft } from "@/insight/draft";

/** A visitor's own shop, kept in this browser until they sign in. */
const KEY = "foreshop.shop";
export function saveLocal(draft: Draft): void {
  localStorage.setItem(KEY, JSON.stringify(draft));
  // A decision belongs to the shop it was tested in.
  localStorage.removeItem(TESTED);
}
export function readLocal(): Draft | null {
  try {
    const parsed = draftSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
export const clearLocal = () => {
  localStorage.removeItem(KEY);
  localStorage.removeItem(TESTED);
};

/** The decision a visitor had on screen when they chose to save, so it is not lost while they sign up. */
const TESTED = "foreshop.decision";
const testedSchema = z.object({ question: z.string().max(LONGEST_QUESTION), changes: changesSchema });
export function keepTested(question: string, changes: Change[]): void {
  if (changes.length) localStorage.setItem(TESTED, JSON.stringify({ question, changes }));
  else localStorage.removeItem(TESTED);
}
export function readTested(): { question: string; changes: Change[] } | null {
  try {
    const parsed = testedSchema.safeParse(JSON.parse(localStorage.getItem(TESTED) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Moves the shop in this browser, and the decision tested in it, to the account. Says where to go next, or null when there is nothing to move. */
export async function moveToAccount(): Promise<string | null> {
  const draft = readLocal();
  if (!draft) return null;
  const tested = readTested();
  const { id } = await call<{ id: string }>("/api/shops", "POST", { draft });
  clearLocal();
  if (!tested) return `/shop/${id}`;
  // The shop is safe by now. If the decision cannot be saved, the owner still gets their shop.
  return call(`/api/shops/${id}/decisions`, "POST", tested).then(
    () => `/shop/${id}/decisions`,
    () => `/shop/${id}`,
  );
}

export async function call<T = unknown>(
  url: string,
  method: "POST" | "PUT" | "DELETE" = "POST",
  body?: unknown,
): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      method,
      ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("The connection was lost. Check it and try again.");
  }
  const data = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok) throw new Error(data?.error ?? "That did not work. Try again in a moment.");
  return data as T;
}
