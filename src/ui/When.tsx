"use client";
import { useInBrowser } from "./hooks";

/** A date in the reader's own time zone. */
export function When({ at }: { at: string }) {
  const here = useInBrowser();
  return (
    <time dateTime={at}>
      {new Date(at).toLocaleDateString("en-US", {
        day: "numeric",
        month: "long",
        year: "numeric",
        ...(here ? {} : { timeZone: "UTC" }),
      })}
    </time>
  );
}
