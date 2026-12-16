import { useMemo } from "react";
import { staffOn, twinOf, type Business, type Side } from "@/engine";
import { useShop } from "@/state/shop";
import type { Actor } from "./crowd";
import { buildPlan, seatsShown, type ShopPlan } from "./plan";
import { shopX } from "./views";

/** The floor plans of both shops as they are right now, and what happens when somebody in them is chosen. */
export function usePlans() {
  const shop = useShop((s) => s.shop);
  const changed = useShop((s) => s.changed);
  const story = useShop((s) => s.story);
  const picked = useShop((s) => s.picked);
  const pick = useShop((s) => s.pick);
  const look = useShop((s) => s.look);

  const weekday = story?.weekday ?? 1;
  const plans = useMemo<Record<Side, ShopPlan> | null>(() => {
    if (!shop) return null;
    const plan = (b: Business) =>
      buildPlan(
        shop.style,
        staffOn(b, weekday),
        seatsShown(shop.business.seats, b.seats),
        b.products.flatMap((p, i) => (p.dailyStock === null ? [] : [{ index: i, name: p.name }])),
      );
    const today = plan(shop.business);
    return { today, change: changed ? plan(changed) : today };
  }, [shop, changed, weekday]);

  const choose = (side: Side) => (who: Actor | number, at: [x: number, z: number]) => {
    if (!story || !plans) return;
    const other = side === "today" ? story.after : story.before;
    if (typeof who === "number") pick({ kind: "staff", side, index: who });
    else pick({ kind: "customer", side, visit: who.visit, twin: changed ? twinOf(other, who.visit) : undefined });
    look({ point: [shopX(plans.today.width, side) + at[0], 1.15, at[1]] });
  };
  /** The number of the chosen person in one shop, as `Crowd.find` knows them. */
  const pickedOn = (side: Side) =>
    picked?.side !== side ? null : picked.kind === "staff" ? -1 - picked.index : picked.visit.customer.id;

  return { shop, changed, story, weekday, plans, choose, pickedOn };
}
