import { twinOf, type DayStory, type Side, type Visit } from "@/engine";

export interface Meeting {
  side: Side;
  visit: Visit;
  twin: Visit | undefined;
}
/** Seconds of the day a person must still stay to be worth introducing. */
export const STAY = 30;
/** One introduction covers both shops, because the card tells what the same person did in each. */
export const meetingKey = (m: Pick<Meeting, "visit">) => String(m.visit.customer.id);

/**
 * Chooses a customer to introduce: someone in the shop right now, starting with people whose day
 * differs between the two shops. With nobody there, it is the next person to arrive.
 */
export function nextToMeet(story: DayStory, sides: Side[], time: number, met: ReadonlySet<string>): Meeting | null {
  const all = sides.flatMap((side): Meeting[] => {
    const [mine, other] = side === "today" ? [story.before, story.after] : [story.after, story.before];
    return mine.visits.map((visit) => ({ side, visit, twin: twinOf(other, visit) }));
  });
  const fresh = all.filter((m) => !met.has(meetingKey(m)));
  const pool = fresh.length ? fresh : all;
  // Someone about to walk out would be gone before anyone could say hello.
  const here = pool.filter((m) => m.visit.arrive + 5 <= time && time < m.visit.leave - STAY);
  const told = (m: Meeting) => (m.visit.bought !== Boolean(m.twin?.bought) ? 2 : 0) + (m.visit.bought ? 0 : 1);
  if (here.length) return here.reduce((a, b) => (told(b) > told(a) ? b : a));
  const soon = (m: Meeting) => (m.visit.arrive >= time ? m.visit.arrive : m.visit.arrive + 86400);
  return pool.length ? pool.reduce((a, b) => (soon(b) < soon(a) ? b : a)) : null;
}
