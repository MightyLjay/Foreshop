import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { shopFor } from "@/server/shops";
import { SavedShop } from "@/ui/SavedShop";

export const metadata: Metadata = { title: "Foreshop" };
export default async function Page({ params }: PageProps<"/shop/[id]">) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/shop/${id}`)}`);
  const found = await shopFor(await db(), user.id, id).catch(() => null);
  if (!found) notFound();
  const { shop, role } = found;
  return (
    <SavedShop
      shop={{ id, name: shop.name, business: shop.business, style: shop.style, role, belief: shop.priceBelief }}
    />
  );
}
