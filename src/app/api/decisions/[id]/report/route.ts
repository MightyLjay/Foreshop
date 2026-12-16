import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { shareReport, stopSharing } from "@/server/shops";

export const POST = route<undefined, { id: string }>(null, async (_, __, { id }) => ({
  token: await shareReport(await db(), (await needUser()).id, id),
}));
export const DELETE = route<undefined, { id: string }>(null, async (_, __, { id }) =>
  stopSharing(await db(), (await needUser()).id, id),
);
