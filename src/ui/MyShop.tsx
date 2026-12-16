"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buildShop } from "@/state/sim";
import { useShop, type Shop } from "@/state/shop";
import { Experience } from "./Experience";
import { keepTested, readLocal } from "./local";

/** A guest's own shop. It stays in this browser until they choose to save it. */
export function MyShop() {
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  useEffect(() => {
    const draft = readLocal();
    if (!draft) {
      router.replace("/new");
      return;
    }
    buildShop(draft).then(
      (r) => setShop({ id: null, name: draft.name, business: r.business, style: draft.style, role: "guest" }),
      () => router.replace("/new"),
    );
  }, [router]);
  const keep = () => {
    const { question, changes } = useShop.getState();
    keepTested(question, changes);
  };
  if (!shop)
    return (
      <div className="loading" role="status" aria-label="Opening your shop">
        <span className="logo">Foreshop</span>
      </div>
    );
  return (
    <Experience
      shop={shop}
      nav={
        <>
          <Link href="/proof">How accurate is it?</Link>
          <Link href="/new?edit=mine">Edit shop</Link>
          <Link href="/sign-in?keep=1" onClick={keep}>
            Save this shop
          </Link>
        </>
      }
      actions={
        <>
          <Link className="btn solid small" href="/sign-in?keep=1" onClick={keep}>
            Save this shop and decision
          </Link>
          <p className="note">
            A free account keeps your shop, checks predictions against what happens, and makes reports you can share.
          </p>
        </>
      }
    />
  );
}
