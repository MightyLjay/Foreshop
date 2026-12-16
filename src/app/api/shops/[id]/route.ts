import { z } from "zod";
import { draftSchema } from "@/insight/draft";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { deleteShop, updateShop } from "@/server/shops";

const input = z.object({ draft: draftSchema });
type P = { id: string };
export const PUT = route<z.infer<typeof input>, P>(input, async ({ draft }, _, { id }) =>
  updateShop(await db(), (await needUser()).id, id, draft),
);
export const DELETE = route<undefined, P>(null, async (_, __, { id }) =>
  deleteShop(await db(), (await needUser()).id, id),
);
