import { z } from "zod";
import { changePassword, currentToken, deleteAccount, signOut } from "@/server/auth";
import { db } from "@/server/db";
import { needUser } from "@/server/guard";
import { Refused, route } from "@/server/http";
import { allow } from "@/server/limits";

const current = z.string().min(1, "Enter your current password").max(200);
/** The same limit for both, because both tell whether a password is right. */
async function careful() {
  const d = await db(),
    user = await needUser();
  if (!(await allow(d, `account:${user.id}`, 10)))
    throw new Refused(429, "Too many attempts today. Try again tomorrow.");
  return { d, user };
}

export const PUT = route(
  z.object({ current, next: z.string().min(10, "Use at least 10 characters for the new password").max(200) }),
  async ({ current, next }) => {
    const { d, user } = await careful();
    await changePassword(d, user.id, current, next, await currentToken());
  },
);
export const DELETE = route(z.object({ current }), async ({ current }) => {
  const { d, user } = await careful();
  await deleteAccount(d, user.id, current);
  await signOut();
});
