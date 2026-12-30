"use client";
import { rivalOf, tally, type Place } from "@/engine";
import { money, namesOf, whereIs } from "@/insight";
import { BUBBLES, overlay } from "@/scene/overlay";
import { useShop } from "@/state/shop";
import { useClock } from "./hooks";

/** Enamel plates above each shop with its running till, plus a pool of thought bubbles. */
export function Tags() {
  const story = useShop((s) => s.story);
  const changed = useShop((s) => s.changed);
  const currency = useShop((s) => s.shop?.business.currency ?? "$");
  const changes = useShop((s) => s.changes);
  const { time } = useClock(4);
  const names = namesOf(changes),
    walk = rivalOf(changes)?.walk ?? 0;
  const label = {
    today: names.today.full,
    change: names.change.full,
    // It is always drawn next door, so its real place is written on it.
    rival: walk < 0.5 ? "The rival" : `The rival, ${whereIs(walk)}`,
  };
  const plate = (side: Place) => {
    const day = side === "today" ? story?.before : side === "change" ? story?.after : story?.rival?.day;
    const t = day ? tally(day, time) : null;
    return (
      <div
        className={`tag ${side}`}
        ref={(el) => {
          overlay.tags[side] = el;
        }}
        style={(side === "change" && !changed) || (side === "rival" && !day) ? { display: "none" } : undefined}
      >
        <b>{label[side]}</b>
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
      {plate("rival")}
      {(["today", "change", "rival"] as const).flatMap((side) =>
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
