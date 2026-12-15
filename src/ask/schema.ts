import { z } from "zod";
import type { Business, Change, Weekday } from "@/engine";

const day = z.number().int().min(0).max(6).transform((d) => d as Weekday);
const days = z.array(day).min(1).max(7);
const percent = z.number().min(-90).max(300);
const price = z.number().positive().max(100_000);
const hour = z.number().min(0).max(24);

export const changeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("price"), product: z.string().min(1), percent }),
  z.object({ type: z.literal("priceTo"), product: z.string().min(1), price }),
  z.object({ type: z.literal("hours"), days, from: hour, to: hour }).refine((c) => c.to > c.from, "Closing time must be after opening time"),
  z.object({ type: z.literal("close"), days }),
  z.object({ type: z.literal("staff"), count: z.number().int().min(1).max(12) }),
  z.object({ type: z.literal("stock"), product: z.string().min(1), percent }),
  z.object({ type: z.literal("addProduct"), name: z.string().trim().min(1).max(40), price, unitCost: z.number().min(0).max(100_000) }),
  z.object({ type: z.literal("removeProduct"), product: z.string().min(1) }),
]);
export const changesSchema = z.array(changeSchema).min(1).max(12);

/**
 * Last gate before the simulator. Whoever wrote the changes, a person, a rule or a language model,
 * they must name real products and actually change something.
 */
export function checkChanges(b: Business, raw: unknown): { changes: Change[] } | { problem: string } {
  const parsed = changesSchema.safeParse(raw);
  if (!parsed.success) return { problem: parsed.error.issues[0]?.message ?? "That change could not be read" };
  const ids = new Set(b.products.map((p) => p.id));
  for (const c of parsed.data) {
    if ("product" in c && c.product !== "all" && !ids.has(c.product)) return { problem: `This shop does not sell ${c.product.replace(/-/g, " ")}` };
    if (c.type === "removeProduct" && c.product === "all") return { problem: "The shop needs to sell at least one thing" };
    if (c.type === "stock" && !b.products.some((p) => p.dailyStock !== null && (c.product === "all" || c.product === p.id))) {
      return { problem: "That is made to order, so there is no daily amount to change" };
    }
  }
  if (parsed.data.filter((c) => c.type === "removeProduct").length >= b.products.length) return { problem: "The shop needs to sell at least one thing" };
  return { changes: parsed.data };
}
