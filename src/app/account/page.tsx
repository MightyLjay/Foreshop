import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { Account } from "@/ui/Account";
import { Plain } from "@/ui/Plain";

export const metadata: Metadata = { title: "Account | Foreshop" };
export default async function Page() {
  const user = await currentUser();
  if (!user) redirect("/sign-in?next=/account");
  return (
    <Plain narrow>
      <Account name={user.name} email={user.email} />
    </Plain>
  );
}
