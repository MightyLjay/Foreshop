import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { shopFor } from "@/server/shops";
import { Builder } from "@/ui/Builder";

export const metadata: Metadata = { title: "Build a shop | Foreshop" };

export default async function New({ searchParams }: PageProps<"/new">) {
  const { edit } = await searchParams;
  const user = await currentUser();
  const ai = Boolean(process.env.GEMINI_API_KEY);
  if (typeof edit !== "string") return <Builder signedIn={user !== null} ai={ai} />;
  if (edit === "mine") return <Builder editing={{ id: null, draft: null }} signedIn={false} ai={ai} />;
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/new?edit=${edit}`)}`);
  const found = await shopFor(await db(), user.id, edit, "owner").catch(() => null);
  if (!found) notFound();
  return <Builder editing={{ id: edit, draft: found.shop.draft }} signedIn ai={ai} />;
}
