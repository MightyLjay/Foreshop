"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./local";

export function Accept({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        className="btn solid"
        onClick={() => {
          call<{ shop: string }>(`/api/invites/${token}`).then(
            ({ shop }) => router.replace(`/shop/${shop}`),
            (e: Error) => setError(e.message),
          );
        }}
      >
        Join this shop
      </button>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
