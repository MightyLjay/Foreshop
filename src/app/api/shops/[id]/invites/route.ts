import { z } from "zod";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { invite } from "@/server/shops";

const input = z.object({ role: z.enum(["owner", "viewer"]) });
export const POST = route<z.infer<typeof input>, { id: string }>(input, async ({ role }, _, { id }) => ({
  token: await invite(await db(), (await needUser()).id, id, role),
}));
