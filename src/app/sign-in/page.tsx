import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { Plain } from "@/ui/Plain";
import { SignIn } from "@/ui/SignIn";

export const metadata: Metadata = { title: "Sign in | Foreshop" };
export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const { next, keep } = await searchParams;
  if (keep !== "1" && (await currentUser())) redirect("/shops");
  return <Plain narrow><SignIn next={typeof next === "string" ? next : null} keep={keep === "1"} /></Plain>;
}
