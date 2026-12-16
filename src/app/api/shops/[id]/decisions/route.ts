import { z } from "zod";
import { changesSchema } from "@/ask/schema";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { saveDecision } from "@/server/shops";

const input = z.object({ question: z.string().max(200), changes: changesSchema });
export const POST = route<z.infer<typeof input>, { id: string }>(input, async ({ question, changes }, _, { id }) => ({
  id: await saveDecision(await db(), (await needUser()).id, id, question, changes),
}));
