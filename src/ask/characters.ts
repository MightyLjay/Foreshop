import type { Business, Visit } from "@/engine";
import { price, visitStory, type Persona } from "@/insight";

/** Everything a character may know: who they are and what happened to them. */
export interface Scene {
  persona: Persona;
  business: Business;
  changed: Business | null;
  today: Visit | null;
  change: Visit | null;
  side: "today" | "change";
}
export interface Line {
  from: "you" | "them";
  text: string;
}

const priceOf = (b: Business | null, id: string) => b?.products.find((p) => p.id === id);

export function knowledge(s: Scene) {
  const visit = s.side === "change" ? s.change : s.today;
  const wanted = visit ? priceOf(s.business, visit.wanted) : undefined;
  const now = visit ? priceOf(s.changed, visit.wanted) : undefined;
  return {
    character: s.persona.traits,
    shop: s.business.kind,
    favourite: wanted
      ? {
          name: wanted.name,
          priceToday: price(wanted.price, s.business.currency),
          ...(s.changed ? { priceWithChange: now ? price(now.price, s.business.currency) : "no longer sold" } : {}),
        }
      : null,
    patience: `about ${Math.max(1, Math.round(s.persona.patienceMinutes))} minutes in a queue`,
    todaysShop: s.today ? visitStory(s.today, s.business) : "did not come",
    ...(s.changed ? { changedShop: s.change ? visitStory(s.change, s.changed) : "did not come" } : {}),
    speakingFrom: s.side === "change" ? "the changed shop" : "today's shop",
  };
}

/** A reply built only from the simulation, used when no AI is available. */
export function plainReply(s: Scene, message: string): string {
  const t = message.toLowerCase();
  const visit = s.side === "change" ? s.change : s.today;
  const other = s.side === "change" ? s.today : s.change;
  const cur = s.business.currency;
  const wanted = visit ? priceOf(s.business, visit.wanted) : undefined;
  const dearer = visit ? priceOf(s.changed ?? s.business, visit.wanted) : undefined;
  const wait = visit ? Math.max(1, Math.round((visit.serveStart - visit.arrive) / 60)) : 0;
  const patience = Math.max(1, Math.round(s.persona.patienceMinutes));

  if (/\b(real|robot|ai|human|bot|fake|who are you)\b/.test(t))
    return "I'm a simulated customer. My choices come from the simulation, and these words only put them into a sentence.";
  if (/\b(price|cost|expensive|cheap|pay|worth|afford|money)\b/.test(t)) {
    if (!wanted) return "I only came for something you no longer sell.";
    const rise =
      dearer && dearer.price !== wanted.price
        ? ` It went from ${price(wanted.price, cur)} to ${price(dearer.price, cur)}.`
        : ` It costs ${price(wanted.price, cur)}.`;
    if (visit?.reason === "price")
      return `I came for ${wanted.name}.${rise} That was more than I wanted to pay, so I left.`;
    if (s.persona.keen < 0.12) return `I watch prices closely.${rise} A little more and I would stop coming.`;
    return `I like your ${wanted.name}.${rise} ${s.persona.keen > 0.6 ? "I'd keep coming even if it went up a bit." : "That's fine for now."}`;
  }
  if (/\b(wait|queue|line|slow|long|fast|quick)\b/.test(t)) {
    if (visit?.reason === "queue") return `I stood there ${wait} minutes and that was my limit.`;
    return `I can wait about ${patience} minutes. ${visit?.bought ? (wait <= 1 ? "Today I was served almost at once." : `Today it took ${wait}.`) : ""}`.trim();
  }
  if (/\b(back|again|return|tomorrow|regular)\b/.test(t))
    return visit?.bought
      ? "Yes, I'd come back. I got what I came for."
      : visit?.reason === "closed"
        ? "Yes, if you're open when I'm free."
        : "Maybe, if that gets sorted out.";
  if (/\b(next door|other shop|difference|instead)\b/.test(t)) {
    if (!s.changed) return "There's only one shop for me to visit so far. Test a change and ask me again.";
    if (!other) return "I wouldn't have come to the other one.";
    return other.bought === visit?.bought
      ? "It went much the same for me in both."
      : other.bought
        ? "Next door I got served, so that one suits me better."
        : "Next door I left with nothing, so this one suits me better.";
  }
  if (/\b(why|leave|left|happen|buy|get|order|want|favou?rite|like)\b/.test(t)) {
    if (visit?.bought)
      return `I came for ${wanted?.name ?? "my usual"} and got it. I'm ${s.persona.traits.join(" and ")}.`;
    const why = {
      price: "It cost more than I wanted to pay.",
      queue: `I waited ${wait} minutes, then gave up.`,
      soldout: `${wanted?.name ?? "What I wanted"} was sold out.`,
      closed: "The door was closed when I got here.",
      missing: "You stopped selling the one thing I come for.",
      full: "I wanted to sit down and every seat was taken.",
      away: "I went somewhere else that day.",
      rival: `I went to the other shop${visit?.because ? { price: ". It was cheaper", queue: ". The queue was shorter", closed: ". You were closed", taste: ". I like it better there" }[visit.because] : ""}.`,
    };
    return why[visit?.reason ?? "closed"];
  }
  return `Ask me about the price, the wait, or why I ${visit?.bought ? "come here" : "left"}.`;
}
