"use client";
import { personaOf, visitStory } from "@/insight";
import { useShop } from "@/state/shop";
import { Icon } from "./Icon";

/** One customer followed through both shops. */
export function Person() {
  const picked = useShop((s) => s.picked);
  const shop = useShop((s) => s.shop);
  const changed = useShop((s) => s.changed);
  const { pick, look } = useShop.getState();
  if (!picked || !shop) return null;
  const who = personaOf(picked.visit);
  const today = picked.side === "today" ? picked.visit : picked.twin;
  const change = picked.side === "change" ? picked.visit : picked.twin;
  const close = () => { pick(null); look(changed ? "wide" : "today"); };
  return (
    <aside className="card person" aria-label={`Customer ${who.name}`}>
      <header>
        <div><h2>{who.name}</h2><p className="note">Simulated customer, {who.traits.join(", ")}</p></div>
        <button className="icon" aria-label="Close" onClick={close}><Icon name="close" /></button>
      </header>
      <div className="story">
        {today && <p><b>Today&apos;s shop.</b> {visitStory(today, shop.business)}</p>}
        {changed && change && <p className="change"><b>With your change.</b> {visitStory(change, changed)}</p>}
        {changed && !today && <p><b>Today&apos;s shop.</b> Would not have come at today&apos;s prices.</p>}
        {changed && !change && <p className="change"><b>With your change.</b> Never comes in.</p>}
      </div>
    </aside>
  );
}
