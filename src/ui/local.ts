import { draftSchema, type Draft } from "@/insight/draft";

/** A visitor's own shop, kept in this browser until they sign in. */
const KEY = "foreshop.shop";
export function saveLocal(draft: Draft): void { localStorage.setItem(KEY, JSON.stringify(draft)); }
export function readLocal(): Draft | null {
  try {
    const parsed = draftSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}
export const clearLocal = () => localStorage.removeItem(KEY);

export async function call<T = unknown>(url: string, method: "POST" | "PUT" | "DELETE" = "POST", body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }); }
  catch { throw new Error("The connection was lost. Check it and try again."); }
  const data = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok) throw new Error(data?.error ?? "That did not work. Try again in a moment.");
  return data as T;
}
