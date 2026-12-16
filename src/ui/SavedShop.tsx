"use client";
import Link from "next/link";
import { useState } from "react";
import { useShop, type Shop } from "@/state/shop";
import { Experience } from "./Experience";
import { call } from "./local";

export function SavedShop({ shop }: { shop: Shop }) {
  return (
    <Experience
      shop={shop}
      nav={
        <>
          <Link href={`/shop/${shop.id}/decisions`}>Decisions</Link>
          {shop.role === "owner" && <Link href={`/new?edit=${shop.id}`}>Edit shop</Link>}
          <Link href="/shops">My shops</Link>
        </>
      }
      actions={
        shop.role === "owner" ? (
          <Save shopId={shop.id!} />
        ) : (
          <p className="note">You can test ideas here. Only an owner can save them.</p>
        )
      }
    />
  );
}

function Save({ shopId }: { shopId: string }) {
  const question = useShop((s) => s.question);
  const changes = useShop((s) => s.changes);
  const [saved, setSaved] = useState<{ key: string; link?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(changes);
  const done = saved?.key === key ? saved : null;
  const save = async (share: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await call<{ id: string }>(`/api/shops/${shopId}/decisions`, "POST", { question, changes });
      setSaved({ key });
      if (share) {
        const { token } = await call<{ token: string }>(`/api/decisions/${id}/report`);
        setSaved({ key, link: `${location.origin}/report/${token}` });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "It could not be saved. Try again.");
    }
    setBusy(false);
  };
  if (done)
    return (
      <div className="saved" role="status">
        <p>
          <b>Saved.</b> When you have tried this for real,{" "}
          <Link href={`/shop/${shopId}/decisions`}>tell Foreshop what happened</Link>.
        </p>
        {done.link && <Share link={done.link} />}
      </div>
    );
  return (
    <>
      <button className="btn solid small" disabled={busy} onClick={() => void save(false)}>
        {busy ? "Saving" : "Save this decision"}
      </button>
      <button className="btn plain small" disabled={busy} onClick={() => void save(true)}>
        Save and share a report
      </button>
      <p className="note">Anyone with a report link can see this shop&apos;s prices, costs and result.</p>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function Share({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="share">
      <input readOnly value={link} aria-label="Link to share" onFocus={(e) => e.target.select()} />
      <button
        className="btn plain small"
        onClick={() => {
          void navigator.clipboard.writeText(link).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
