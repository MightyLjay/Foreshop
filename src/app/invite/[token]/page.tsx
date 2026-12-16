import type { Metadata } from "next";
import Link from "next/link";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";
import { readInvite } from "@/server/shops";
import { Accept } from "@/ui/Accept";
import { Plain } from "@/ui/Plain";

export const metadata: Metadata = { title: "Invitation | Foreshop", robots: { index: false } };
export default async function Page({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const user = await currentUser(),
    found = await readInvite(await db(), token);
  return (
    <Plain narrow>
      <section className="sign">
        {!found ? (
          <>
            <h1 className="wide-type">This invitation has ended</h1>
            <p>It was already used or is older than seven days. Ask the owner for a new link.</p>
          </>
        ) : (
          <>
            <h1 className="wide-type">Join {found.shop}</h1>
            <p>
              {found.role === "owner"
                ? "You will be able to change the shop, save decisions and invite others."
                : "You will be able to look around the shop and test ideas in it."}
            </p>
            {user ? (
              <Accept token={token} />
            ) : (
              <Link className="btn solid" href={`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`}>
                Sign in to join
              </Link>
            )}
          </>
        )}
      </section>
    </Plain>
  );
}
