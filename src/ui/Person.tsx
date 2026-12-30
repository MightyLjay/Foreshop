"use client";
import { useEffect, useRef, useState } from "react";
import type { Line } from "@/ask/characters";
import { talkTo } from "@/ask/client";
import { staffBusy, staffOn, switchedShop, type Place, type Visit } from "@/engine";
import { namesOf, personaOf, visitStory } from "@/insight";
import { useShop, type Picked } from "@/state/shop";
import { Icon } from "./Icon";

export function Person() {
  const picked = useShop((s) => s.picked);
  if (!picked) return null;
  return picked.kind === "staff" ? (
    <Worker key={`${picked.side}${picked.index}`} side={picked.side} index={picked.index} />
  ) : (
    <Customer key={`${picked.side}${picked.visit.customer.id}`} picked={picked} />
  );
}

function Card({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  const changed = useShop((s) => s.changed);
  const { pick, look } = useShop.getState();
  const close = () => {
    pick(null);
    look(changed ? "wide" : "today");
    document.getElementById("meet")?.focus({ preventScroll: true });
  };
  const card = useRef<HTMLElement>(null);
  // The card opens away from the button that was pressed, so the keyboard is moved to it.
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
  }, []);
  return (
    <aside
      ref={card}
      tabIndex={-1}
      className="card person"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <header>
        <div>
          <h2>{title}</h2>
          <p className="note">{note}</p>
        </div>
        <button className="icon" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      {children}
    </aside>
  );
}

const QUESTIONS = {
  left: ["Why did you leave?", "What would bring you back?", "How did it go next door?"],
  bought: ["What do you think of the price?", "How was the wait?", "Would you come back?"],
};

/** One customer followed through both shops, who can be asked about it. */
function Customer({ picked }: { picked: Extract<Picked, { kind: "customer" }> }) {
  const shop = useShop((s) => s.shop);
  const changed = useShop((s) => s.changed);
  const rival = useShop((s) => s.story?.rival);
  const names = namesOf(useShop((s) => s.changes));
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines, waiting]);
  if (!shop) return null;

  const who = personaOf(picked.visit, picked.side === "change" && changed ? changed : shop.business);
  const { visit, side } = picked;
  const there = side === "rival" && rival ? visit : null;
  // One of the owner's customers at the rival. What they did in the owner's shop is that they left it.
  const switched: Visit | null =
    there?.from === "you" && switchedShop(there) ? { ...there, bought: false, reason: "rival" } : null;
  /** Somebody who always goes to the rival has nothing to say about this shop. */
  const stranger = there !== null && !switched;
  const today = (side === "today" ? visit : picked.twin) ?? null;
  const change = changed ? ((side === "change" ? visit : side === "rival" ? switched : picked.twin) ?? null) : null;
  const say = async (message: string) => {
    if (!message.trim() || waiting) return;
    setText("");
    setWaiting(true);
    setLines((l) => [...l, { from: "you", text: message }]);
    const reply = await talkTo(
      { persona: who, business: shop.business, changed, today, change, side: side === "today" ? "today" : "change" },
      lines,
      message,
    );
    setLines((l) => [...l, { from: "them", text: reply }]);
    setWaiting(false);
  };
  return (
    <Card title={who.name} note={`Simulated customer, ${who.traits.join(", ")}`}>
      <div className="story">
        {!stranger && (
          <p>
            <b>{changed ? `${names.today.full}.` : "Today's shop."}</b>{" "}
            {today
              ? visitStory(today, shop.business)
              : switchedShop(visit)
                ? "Goes to the rival."
                : "Would not have come to the shop as it is today."}
          </p>
        )}
        {changed && !stranger && (
          <p className="change">
            <b>{names.change.full}.</b> {change ? visitStory(change, changed) : "Never comes in."}
          </p>
        )}
        {there && rival && (
          <p className="rival">
            <b>At the rival.</b> {visitStory(there, rival.shop)}
          </p>
        )}
      </div>
      {lines.length > 0 && (
        <div className="chat" role="log" aria-label={`Conversation with ${who.name}`}>
          {lines.map((l, i) => (
            <p key={i} className={l.from}>
              {l.text}
            </p>
          ))}
          {waiting && (
            <p className="them" aria-label="Thinking">
              …
            </p>
          )}
          <div ref={end} />
        </div>
      )}
      {lines.length === 0 && !stranger && (
        <div className="ideas" style={{ marginTop: 0 }}>
          {QUESTIONS[visit.bought && !switched ? "bought" : "left"]
            .filter((q) => changed || !q.includes("next door"))
            .map((q) => (
              <button key={q} onClick={() => void say(q)}>
                {q}
              </button>
            ))}
        </div>
      )}
      {!stranger && (
        <form
          className="talk"
          onSubmit={(e) => {
            e.preventDefault();
            void say(text);
          }}
        >
          <input
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Ask ${who.name} something`}
            aria-label={`Ask ${who.name} something`}
            autoComplete="off"
          />
          <button className="btn plain" disabled={!text.trim() || waiting}>
            Ask
          </button>
        </form>
      )}
      <p className="source" style={{ marginTop: 0 }}>
        {stranger ? "The story is simulated." : "The story is simulated. The words are an illustration."}
      </p>
    </Card>
  );
}

/** Staff show how busy they are, which is what a staffing decision comes down to. */
function Worker({ side, index }: { side: Place; index: number }) {
  const shop = useShop((s) => s.shop);
  const changed = useShop((s) => s.changed);
  const story = useShop((s) => s.story);
  if (!shop || !story) return null;
  const { rival } = story;
  const here = side === "rival" && rival ? rival.shop : side === "today" ? shop.business : (changed ?? shop.business);
  const day = side === "rival" && rival ? rival.day : side === "today" ? story.before : story.after;
  const served = day.visits.filter((v) => v.bought && v.server === index);
  const hours = here.open[story.weekday];
  const busy = hours ? served.reduce((t, v) => t + v.serveEnd - v.serveStart, 0) / ((hours.to - hours.from) * 3600) : 0;
  const pct = (n: number) => `${Math.round(Math.min(1, n) * 100)}%`;
  const title = here.staff.title[0]!.toUpperCase() + here.staff.title.slice(1);
  return (
    <Card
      title={`${title} ${index + 1} of ${staffOn(here, story.weekday)}`}
      note={side === "rival" ? "Simulated staff of the rival" : "Simulated staff"}
    >
      <div className="story">
        <p className={side}>
          Serves {served.length} customers this day and is busy {pct(busy)} of the time.
        </p>
        {changed && side !== "rival" && (
          <p>
            Across the team: {pct(staffBusy(shop.business, story.weekday, story.before))} busy today,{" "}
            {pct(staffBusy(changed, story.weekday, story.after))} with your change.
          </p>
        )}
      </div>
    </Card>
  );
}
