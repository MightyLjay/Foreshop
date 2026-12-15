import { currentUser, type User } from "./auth";
import { Refused } from "./http";

export async function needUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new Refused(401, "Sign in to continue");
  return user;
}
