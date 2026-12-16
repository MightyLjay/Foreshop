import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { deleteDecision } from "@/server/shops";

export const DELETE = route<undefined, { id: string }>(null, async (_, __, { id }) =>
  deleteDecision(await db(), (await needUser()).id, id),
);
