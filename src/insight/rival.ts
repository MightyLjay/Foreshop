import {
  applyChanges,
  isEvent,
  rivalOf,
  UNDERCUT,
  type AnswerKind,
  type Business,
  type Change,
  type Outcome,
  type Side,
} from "@/engine";
import { hoursFor, openDays } from "./suggest";
import { hourName } from "./describe";
import { about, money } from "./money";

/** "matches your prices", after "The rival" or "it". */
export const ANSWERED: Record<AnswerKind, string> = {
  nothing: "does nothing",
  match: "matches your prices",
  undercut: `goes ${UNDERCUT}% below your prices`,
  longer: "stays open an hour longer than you",
};
/** The same answers as choices in a list. */
export const COULD: Record<AnswerKind, string> = {
  nothing: "Do nothing",
  match: "Match your prices",
  undercut: `Go ${UNDERCUT}% below you`,
  longer: "Stay open an hour longer",
};

/** Names for the numbers side by side, because "today" is wrong once a rival has opened. */
export function columnsOf(o: Outcome): { name: string; week: Outcome["before"] }[] {
  const r = o.rival;
  if (!r)
    return [
      { name: "Today", week: o.before },
      { name: "With change", week: o.after },
    ];
  if (!r.decision)
    return [
      { name: r.news === "opens" ? "Today" : "Before", week: o.before },
      { name: r.news === "opens" ? "With the rival" : "After", week: o.after },
    ];
  const start = { name: r.news === "none" ? "Today" : "If you do nothing", week: o.before };
  return r.first
    ? [start, { name: "With change", week: r.first.after }, { name: "After its answer", week: o.after }]
    : [start, { name: "With change", week: o.after }];
}

/** What the two versions of the owner's shop stand for in this test, in full and for a small button. */
export function namesOf(changes: Change[]): Record<Side, { full: string; short: string }> {
  const r = rivalOf(changes),
    decision = changes.some((c) => c.type !== "rival" && !isEvent(c));
  const change = { full: "With your change", short: "With change" };
  if (!r) return { today: { full: "Today", short: "Today" }, change };
  if (!decision)
    return r.news === "opens"
      ? { today: { full: "Today", short: "Today" }, change: { full: "With the rival", short: "With rival" } }
      : { today: { full: "Before", short: "Before" }, change: { full: "After", short: "After" } };
  return r.news === "none"
    ? { today: { full: "Today", short: "Today" }, change }
    : { today: { full: "If you do nothing", short: "Do nothing" }, change };
}

/** What the rival does about the decision, in one sentence. Null when there was nothing to answer. */
export function answerText(o: Outcome, currency: string): string | null {
  const r = o.rival;
  if (!r?.decision) return null;
  if (!r.noticed) return "Your change hardly touches the rival, so it carries on as before.";
  if (r.answer === "nothing" || !r.first)
    return r.choices.length > 1
      ? "The rival notices, but nothing it could do would earn it more, so it carries on as before."
      : "The rival notices, but has nothing to answer with, so it carries on as before.";
  const gain = r.choices.find((c) => c.kind === r.answer)?.gain ?? 0,
    first = about(r.first.profitChange.likely);
  return `The rival ${ANSWERED[r.answer]}, because that earns it about ${money(about(gain), currency)} a week more than doing nothing. Until then your change is worth about ${money(first, currency, true)} a week.`;
}

/** How a gain changes once the rival has answered, for the headline. */
export const UNTIL: Record<Exclude<AnswerKind, "nothing">, string> = {
  match: "matches your prices",
  undercut: "undercuts you",
  longer: "opens longer than you",
};

export interface Reply {
  label: string;
  changes: Change[];
}
/** What the owner could do about a rival. Each one keeps the rival, and lets it answer. */
export function repliesTo(b: Business, changes: Change[]): Reply[] {
  const r = rivalOf(changes);
  if (!r || changes.some((c) => !isEvent(c) && c.type !== "rival")) return [];
  const list: Reply[] = [];
  const add = (label: string, more: Change[]) => list.push({ label, changes: [...changes, ...more] });
  const all = (percent: number): Change => ({ type: "price", product: "all", percent });
  if (r.price) add(r.price < 0 ? "Match its prices" : `Raise prices ${r.price}% too`, [all(r.price)]);
  const below = Math.round(((1 + r.price / 100) * (1 - UNDERCUT / 100) - 1) * 100);
  if (r.price <= 0 && below >= -40) add(`Go ${UNDERCUT}% below it`, [all(below)]);
  const open = openDays(applyChanges(b, changes)),
    latest = Math.max(0, ...open.map((h) => h.to));
  if (open.length && latest <= 22)
    add(
      `Stay open until ${hourName(latest + 2)}`,
      hoursFor(open, (h) => ({ from: h.from, to: Math.max(h.to, latest + 2) })),
    );
  add(`Add a ${b.staff.title}`, [{ type: "staff", count: b.staff.count + 1 }]);
  return list;
}
/** The things that happen to the shop. Every choice in a comparison is tried with these in place. */
export const situationOf = (changes: Change[]): Change[] =>
  rivalOf(changes) ? changes.filter((c) => c.type === "rival" || isEvent(c)) : [];
/** A shop like the owner's own, next door, that can answer a decision. */
export const RIVAL_NEXT_DOOR: Change = { type: "rival", news: "none", price: 0, walk: 0 };
