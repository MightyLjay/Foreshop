"use client";
import Link from "next/link";
import type { Change } from "@/engine";
import type { Known, Shop } from "@/state/shop";
import { Experience } from "./Experience";

/** A decision someone can walk into: the same shop, the same customers and the same result its owner saw. */
export function Report({
  shop,
  question,
  changes,
  known,
  when,
}: {
  shop: Shop;
  question: string;
  changes: Change[];
  known: Known;
  when: string;
}) {
  return (
    <Experience
      shop={shop}
      report={{ question, changes, known, when }}
      nav={
        <>
          <Link href="/proof">How accurate is it?</Link>
          <Link href="/">What is Foreshop?</Link>
        </>
      }
    />
  );
}
