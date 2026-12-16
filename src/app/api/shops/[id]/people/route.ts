import { z } from "zod";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { route } from "@/server/http";
import { removePerson } from "@/server/shops";

const input = z.object({ person: z.string().max(40) });
export const DELETE = route<z.infer<typeof input>, { id: string }>(input, async ({ person }, _, { id }) =>
  removePerson(await db(), (await needUser()).id, id, person),
);
