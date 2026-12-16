import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { acceptInvite } from "@/server/shops";

export const POST = route<undefined, { token: string }>(null, async (_, __, { token }) => ({
  shop: await acceptInvite(await db(), (await needUser()).id, token),
}));
