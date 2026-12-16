"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./local";
import { Share } from "./SavedShop";

type Role = "owner" | "viewer";

export function SharedWith({
  shopId,
  people,
  me,
  owner,
}: {
  shopId: string;
  people: { id: string; name: string; role: Role }[];
  me: string;
  owner: boolean;
}) {
  const router = useRouter();
  const [link, setLink] = useState<{ url: string; role: Role } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Try again.");
    }
  };
  const invite = (role: Role) =>
    run(async () => {
      const { token } = await call<{ token: string }>(`/api/shops/${shopId}/invites`, "POST", { role });
      setLink({ url: `${location.origin}/invite/${token}`, role });
    });
  const remove = (person: string) =>
    run(async () => {
      await call(`/api/shops/${shopId}/people`, "DELETE", { person });
      if (person === me) router.replace("/shops");
      router.refresh();
    });
  return (
    <section>
      <h2>Who can see this shop</h2>
      <ul className="people">
        {people.map((p) => (
          <li key={p.id}>
            <span>
              {p.name}
              {p.id === me && " (you)"}
            </span>
            <span className="note">{p.role === "owner" ? "Owner" : "Can view"}</span>
            {(owner || p.id === me) && people.length > 1 && (
              <button className="link" onClick={() => void remove(p.id)}>
                {p.id === me ? "Leave" : "Remove"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {owner && (
        <div className="actions">
          <button className="btn plain small" onClick={() => void invite("viewer")}>
            Invite someone to view
          </button>
          <button className="btn plain small" onClick={() => void invite("owner")}>
            Invite another owner
          </button>
        </div>
      )}
      {link && (
        <div className="invite">
          <Share link={link.url} />
          <p className="note">
            {link.role === "owner"
              ? "Whoever opens this can change and delete the shop."
              : "Whoever opens this can look and test, but not save."}{" "}
            It works once and lasts seven days.
          </p>
        </div>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      {owner && (
        <div className="actions end">
          {sure ? (
            <>
              <button
                className="btn small danger"
                onClick={() =>
                  void run(async () => {
                    await call(`/api/shops/${shopId}`, "DELETE");
                    router.replace("/shops");
                    router.refresh();
                  })
                }
              >
                Delete the shop and all its decisions
              </button>
              <button className="btn plain small" onClick={() => setSure(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button className="link" onClick={() => setSure(true)}>
              Delete this shop
            </button>
          )}
        </div>
      )}
    </section>
  );
}
