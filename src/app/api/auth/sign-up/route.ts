import { z } from "zod";
import { hashPassword, signInAs } from "@/server/auth";
import { db } from "@/server/db";
import { Refused, route } from "@/server/http";
import { allow, visitorKey } from "@/server/limits";
import { users } from "@/server/schema";

const input = z.object({
  name: z.string().trim().min(1, "Enter your name").max(60),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email("Enter a valid email address")),
  password: z.string().min(10, "Use at least 10 characters for the password").max(200),
});
export const POST = route(input, async ({ name, email, password }, request) => {
  const d = await db();
  if (!(await allow(d, `sign-up:${visitorKey(request)}`, 10)))
    throw new Refused(429, "Too many new accounts from here today. Try again tomorrow.");
  const [user] = await d
    .insert(users)
    .values({ name, email, password: await hashPassword(password) })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!user) throw new Refused(409, "There is already an account with that email. Sign in instead.");
  await signInAs(user.id);
});
