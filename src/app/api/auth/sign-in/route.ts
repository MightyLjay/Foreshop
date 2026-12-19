import { eq } from "drizzle-orm";
import { z } from "zod";
import { checkPassword, signInAs } from "@/server/auth";
import { db } from "@/server/db";
import { Refused, route } from "@/server/http";
import { allow, digest, visitorKey } from "@/server/limits";
import { users } from "@/server/schema";

const input = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email").max(200),
  password: z.string().min(1, "Enter your password").max(200),
});
export const POST = route(input, async ({ email, password }, request) => {
  const d = await db(),
    who = visitorKey(request);
  // Limited by visitor as well as by account, so nobody can lock a stranger out by guessing.
  // The visitor's own limit comes first, so a visitor past it adds nothing more to the database.
  if (!(await allow(d, `sign-in:${who}`, 60)) || !(await allow(d, `sign-in:${who}:${digest(email).slice(0, 16)}`, 15)))
    throw new Refused(429, "Too many attempts today. Try again tomorrow.");
  const [user] = await d
    .select({ id: users.id, password: users.password })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (!(await checkPassword(password, user?.password)) || !user)
    throw new Refused(401, "That email and password do not match an account");
  await signInAs(user.id);
});
