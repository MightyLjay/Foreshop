import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { Plain } from "@/ui/Plain";
import { SignIn } from "@/ui/SignIn";

export const metadata: Metadata = { title: "Sign in | Foreshop" };
export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const { next, keep } = await searchParams;
  const user = await currentUser();
  if (keep !== "1" && user) redirect("/shops");
  return (
    <Plain narrow>
      <SignIn next={typeof next === "string" ? next : null} keep={keep === "1"} known={user !== null} />
    </Plain>
  );
}
