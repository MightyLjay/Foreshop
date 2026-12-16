import { z } from "zod";
import { draftSchema } from "@/insight/draft";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { createShop } from "@/server/shops";

export const POST = route(z.object({ draft: draftSchema }), async ({ draft }) => ({
  id: await createShop(await db(), (await needUser()).id, draft),
}));
