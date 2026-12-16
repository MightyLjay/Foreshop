"use client";
import { tally } from "@/engine";
import { money } from "@/insight";
import { BUBBLES, overlay } from "@/scene/overlay";
import { useShop } from "@/state/shop";
import { useClock } from "./hooks";

/** Enamel plates above each shop with its running till, plus a pool of thought bubbles. */
export function Tags() {
  const story = useShop((s) => s.story);
  const changed = useShop((s) => s.changed);
  const currency = useShop((s) => s.shop?.business.currency ?? "$");
  const { time } = useClock(4);
  const plate = (side: "today" | "change") => {
    const day = side === "today" ? story?.before : story?.after;
    const t = day ? tally(day, time) : null;
    return (
      <div
        className={`tag ${side}`}
        ref={(el) => {
          overlay.tags[side] = el;
        }}
        style={side === "change" && !changed ? { display: "none" } : undefined}
      >
        <b>{side === "today" ? "Today" : "With your change"}</b>
        {t && (
          <span className="num">
            {t.served} served, {money(t.sales, currency)}
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="pins" aria-hidden="true">
      {plate("today")}
      {plate("change")}
      {(["today", "change"] as const).flatMap((side) =>
        Array.from({ length: BUBBLES }, (_, i) => (
          <div
            key={side + i}
            className="bubble"
            ref={(el) => {
              overlay.bubbles[side][i] = el;
            }}
          />
        )),
      )}
    </div>
  );
}
