"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Frame } from "@/ui/Frame";

/** Shown instead of a page that failed, with a way to try it again. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Frame narrow>
      <section className="sign">
        <h1 className="wide-type">This page stopped working</h1>
        <p>
          Nothing you saved is lost. Trying again usually helps.
          {error.digest ? ` If it keeps happening, this code helps to find the cause: ${error.digest}.` : ""}
        </p>
        <div className="actions">
          <button className="btn solid" onClick={reset}>
            Try again
          </button>
          <Link className="btn plain" href="/">
            Go to the street
          </Link>
        </div>
      </section>
    </Frame>
  );
}
