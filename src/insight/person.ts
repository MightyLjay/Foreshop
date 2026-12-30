import { hash, switchedShop, timeLabel, type Business, type LeaveReason, type Visit } from "@/engine";
import { price } from "./money";

const NAMES = [
  "Alex",
  "Sam",
  "Noor",
  "Kai",
  "Robin",
  "Ari",
  "Jules",
  "Mika",
  "Rene",
  "Sasha",
  "Toni",
  "Remy",
  "Nico",
  "Dara",
  "Emery",
  "Lou",
  "Quinn",
  "Rowan",
  "Sol",
  "Teo",
  "Uma",
  "Val",
  "Wren",
  "Yuki",
  "Zuri",
  "Ines",
  "Omar",
  "Priya",
  "Luca",
  "Maya",
];

/** Who this person is, worked out only from what the simulation knows about them. */
export interface Persona {
  name: string;
  traits: string[];
  patienceMinutes: number;
  keen: number;
}

/** Why somebody came who does not come today. */
export function newHere(v: Visit, b?: Business): string {
  if (v.from)
    return !switchedShop(v)
      ? "here for the prices"
      : v.from === "you"
        ? "usually at your shop"
        : "usually at the rival";
  if (b?.products.find((p) => p.id === v.wanted)?.isNew) return "here for something new";
  if (b?.delivery) return "collecting a delivery order";
  return (b?.visitors?.change ?? 0) > 0 ? "here for the first time" : "here for the lower price";
}

export function personaOf(v: Visit, b?: Business): Persona {
  const patience = v.customer.patience / 60;
  // The threshold says how soon a price rise loses them: near 1 leaves first, near 0 stays longest.
  const keen = 1 - Math.min(1, v.customer.threshold);
  const traits = [
    patience < 3 ? "in a hurry" : patience > 9 ? "happy to wait" : "fairly patient",
    v.isNew ? newHere(v, b) : keen < 0.12 ? "watching every price" : keen > 0.6 ? "a loyal regular" : "a regular",
  ];
  return { name: NAMES[hash(v.customer.seed, 41) % NAMES.length]!, traits, patienceMinutes: patience, keen };
}

const list = (items: string[], b: Business) => {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i, (counts.get(i) ?? 0) + 1);
  const words = [...counts].map(
    ([id, n]) => `${n > 1 ? `${n} × ` : ""}${b.products.find((p) => p.id === id)?.name ?? id}`,
  );
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? "nothing");
};
const minutes = (s: number) => {
  const m = Math.round(s / 60);
  return m < 1 ? "no wait" : m === 1 ? "a 1 minute wait" : `a ${m} minute wait`;
};

/** Why somebody picked the other shop. */
export const WENT: Record<NonNullable<Visit["because"]>, string> = {
  price: ", because it is cheaper",
  queue: ", because the queue is shorter",
  closed: ", because it is open",
  taste: ", because they like it better",
};

export function visitStory(v: Visit, b: Business): string {
  const wanted = b.products.find((p) => p.id === v.wanted)?.name ?? "something we no longer sell";
  if (v.bought)
    return `Came in at ${timeLabel(v.arrive)}, had ${minutes(v.serveStart - v.arrive)}, and spent ${price(v.spent, b.currency)} on ${list(v.items, b)}.`;
  const why: Record<LeaveReason, string> = {
    price: `wanted ${wanted}, but it cost too much and they left`,
    queue: `gave up after queueing ${Math.max(1, Math.round((v.serveStart - v.arrive) / 60))} minutes`,
    soldout: `wanted ${wanted}, but it was sold out`,
    closed: "found the shop closed",
    missing: "came for something that is no longer sold",
    full: "wanted to sit down, but every seat was taken",
    away: "decided to go somewhere else",
    rival: `went to the rival${v.because ? WENT[v.because] : ""}`,
  };
  return `Arrived at ${timeLabel(v.arrive)} and ${why[v.reason ?? "price"]}.`;
}
