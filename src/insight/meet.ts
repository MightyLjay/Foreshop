import { switchedShop, twinOf, type DayStory, type Place, type Visit } from "@/engine";

export interface Meeting {
  side: Place;
  visit: Visit;
  twin: Visit | undefined;
}
/** Seconds of the day a person must still stay to be worth introducing. */
export const STAY = 30;
/** One introduction covers every shop, because the card tells what the same person did in each. */
export const meetingKey = (m: Pick<Meeting, "visit">) => String(m.visit.customer.id);

/**
 * Chooses a customer to introduce: someone in the shop right now, starting with people whose day
 * differs between the two shops or who left one shop for the other. With nobody there, it is the
 * next person to arrive.
 */
export function nextToMeet(story: DayStory, sides: Place[], time: number, met: ReadonlySet<string>): Meeting | null {
  const theirs = story.rival?.day;
  const all = sides.flatMap((side): Meeting[] => {
    if (side === "rival" && !theirs) return [];
    const mine = side === "today" ? story.before : side === "change" ? story.after : theirs!,
      other = side === "today" ? story.after : story.before,
      // Whoever ends up in the other shop is met there, because that is where they are drawn.
      next = side === "change" ? theirs : side === "rival" ? story.after : undefined;
    const gone = new Set(next?.visits.filter((v) => v.from).map((v) => v.customer.id));
    return mine.visits
      .filter((v) => !gone.has(v.customer.id))
      .map((visit) => ({ side, visit, twin: twinOf(other, visit) }));
  });
  const fresh = all.filter((m) => !met.has(meetingKey(m)));
  const pool = fresh.length ? fresh : all;
  // Someone about to walk out would be gone before anyone could say hello.
  const here = pool.filter((m) => m.visit.arrive + 5 <= time && time < m.visit.leave - STAY);
  const told = (m: Meeting) =>
    switchedShop(m.visit)
      ? 4
      : m.side === "rival"
        ? 0
        : (m.visit.bought !== Boolean(m.twin?.bought) ? 2 : 0) + (m.visit.bought ? 0 : 1);
  if (here.length) return here.reduce((a, b) => (told(b) > told(a) ? b : a));
  const soon = (m: Meeting) => (m.visit.arrive >= time ? m.visit.arrive : m.visit.arrive + 86400);
  return pool.length ? pool.reduce((a, b) => (soon(b) < soon(a) ? b : a)) : null;
}
