import { z } from "zod";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { recordActual } from "@/server/shops";

const amount = z.number().positive("Both numbers must be above zero").max(1e9);
const input = z.object({
  measure: z.enum(["customers", "sales"]),
  before: amount,
  after: amount,
  weeks: z.number().int().min(1).max(52),
});
export const PUT = route<z.infer<typeof input>, { id: string }>(input, async (actual, _, { id }) => ({
  check: await recordActual(await db(), (await needUser()).id, id, actual),
}));
export const DELETE = route<undefined, { id: string }>(null, async (_, __, { id }) => {
  await recordActual(await db(), (await needUser()).id, id, null);
});
