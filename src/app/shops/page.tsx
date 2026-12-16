import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { kindOf } from "@/insight/kinds";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { listShops } from "@/server/shops";
import { Plain } from "@/ui/Plain";

export const metadata: Metadata = { title: "My shops | Foreshop" };
export default async function Page() {
  const user = await currentUser();
  if (!user) redirect("/sign-in?next=/shops");
  const shops = await listShops(await db(), user.id);
  return (
    <Plain>
      <div className="split">
        <h1 className="wide-type">My shops</h1>
        <Link className="btn solid" href="/new">
          Build a shop
        </Link>
      </div>
      {shops.length === 0 && (
        <p className="lead">You have no shops yet. Describe one in a sentence and Foreshop will open it.</p>
      )}
      <ul className="fronts">
        {shops.map((s) => (
          <li key={s.id}>
            <Link href={`/shop/${s.id}`} className="front">
              <b className="wide-type">{s.name}</b>
            </Link>
            <p>
              {kindOf(s.kind).label}
              {s.role === "viewer" && ", view only"}
            </p>
            <Link href={`/shop/${s.id}/decisions`} className="link">
              {s.decisions === 0
                ? "No decisions saved"
                : s.decisions === 1
                  ? "1 saved decision"
                  : `${s.decisions} saved decisions`}
            </Link>
          </li>
        ))}
      </ul>
    </Plain>
  );
}
