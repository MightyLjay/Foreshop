import type { DayResult, LeaveReason, Visit } from "@/engine";
import { hash } from "@/engine/random";
import { along, type ShopPlan, type Spot, type Vec2 } from "./plan";

/**
 * Turns one simulated day into people with places to be. The engine decides who comes, how long
 * they wait and why they leave. This file only decides where they stand while it happens.
 */
export type Phase = "away" | "entering" | "browsing" | "queueing" | "served" | "staying" | "deciding" | "leaving";

export interface Actor {
  visit: Visit;
  seat: Spot | null;
  browse: Spot | null;
  side: 1 | -1;
  /** When the same member of staff starts on the next customer. */
  nextAt: number;
}

export interface Goal {
  phase: Phase;
  spot: Spot;
}

export const THOUGHTS: Record<LeaveReason, string> = {
  price: "Too expensive now",
  queue: "This queue is too long",
  soldout: "They sold out",
  closed: "Oh, it's closed",
  missing: "They stopped selling it",
  full: "There's nowhere to sit",
  away: "I'll go somewhere else",
  rival: "I'll go next door",
};
/** What somebody thinks on the way from one shop to the other. */
export const CROSSING: Record<NonNullable<Visit["because"]>, string> = {
  price: "It's cheaper over there",
  queue: "The queue is shorter there",
  closed: "They're still open",
  taste: "I'll try the other one",
};

/** `gone` are the people who end up in the other shop. They are drawn there, so nobody is in two places. */
export function castActors(day: DayResult, plan: ShopPlan, gone?: ReadonlySet<number>): Actor[] {
  const freeAt = plan.seats.map(() => 0);
  const served = day.visits.filter((v) => v.serveEnd > v.serveStart).sort((a, b) => a.serveStart - b.serveStart);
  const nextAt = new Map(
    served.map((v, i) => [v, served.slice(i + 1).find((w) => w.server === v.server)?.serveStart ?? Infinity]),
  );
  const here = gone?.size ? day.visits.filter((v) => !gone.has(v.customer.id)) : day.visits;
  return here.map((visit) => {
    const key = visit.customer.seed;
    let seat: Spot | null = null;
    if (visit.bought && visit.leave - visit.serveEnd > 120 && plan.seats.length > 0) {
      const first = hash(key, 5) % plan.seats.length;
      for (let i = 0; i < plan.seats.length && !seat; i++) {
        const s = (first + i) % plan.seats.length;
        if ((freeAt[s] ?? 0) <= visit.serveEnd) {
          freeAt[s] = visit.leave + 60;
          seat = plan.seats[s] ?? null;
        }
      }
    }
    return {
      visit,
      seat,
      nextAt: nextAt.get(visit) ?? Infinity,
      browse: plan.browse.length ? (plan.browse[hash(key, 6) % plan.browse.length] ?? null) : null,
      side: hash(key, 7) % 2 ? 1 : -1,
    };
  });
}

/** Real seconds it takes to walk from the pavement to the line. */
const WALK_IN = 3.2;
/** Extra time for somebody who comes from the door of the shop next door. */
const CROSS = 3;
const crossing = (v: Visit) => (v.from ? CROSS : 0);
const SLOT = 0.62;
const DOOR_OUTSIDE = 0.9;

/**
 * Where an actor should be at time `t`. `rate` is simulated seconds per real second: walking in,
 * hesitating and walking out take real time, so they need a head start when the clock runs fast.
 */
export function goalAt(a: Actor, t: number, rate: number, plan: ShopPlan, queuePlace: number): Goal {
  const v = a.visit;
  const walkIn = (WALK_IN + crossing(v)) * rate;
  const look = a.browse && v.reason !== "closed" ? 5 * rate : 0;
  const hesitate = 2.6 * rate;
  const outside: Spot = { at: [plan.width * 0.75 * a.side + plan.doorX * 0.2, 1.7], face: 0 };
  const away: Goal = { phase: "away", spot: outside };

  if (t < v.arrive - walkIn - look) return away;
  if (v.reason === "closed") {
    if (t < v.arrive + hesitate)
      return {
        phase: t < v.arrive ? "entering" : "deciding",
        spot: { at: [plan.doorX + 0.3 + (v.customer.id % 3) * 0.55, DOOR_OUTSIDE], face: Math.PI },
      };
    return { phase: "leaving", spot: outside };
  }
  if (t < v.arrive) {
    if (a.browse) return { phase: t < v.arrive - look ? "entering" : "browsing", spot: a.browse };
    return { phase: "entering", spot: along(plan.queue, queuePlace * SLOT) };
  }
  if (!v.bought && v.reason !== "queue") {
    // People weighing up the price stand beside the line, not in it.
    const line = along(plan.queue, 0.5 + (v.customer.id % 3) * 0.6);
    const menu: Spot = a.browse ?? { at: [line.at[0] - 0.75, line.at[1] + 0.35], face: line.face };
    if (t < v.arrive + hesitate) return { phase: "deciding", spot: menu };
    return { phase: "leaving", spot: outside };
  }
  if (t < v.serveStart) return { phase: "queueing", spot: along(plan.queue, queuePlace * SLOT) };
  if (v.reason === "queue") {
    return t < v.serveStart + hesitate * 0.7
      ? { phase: "deciding", spot: along(plan.queue, queuePlace * SLOT) }
      : { phase: "leaving", spot: outside };
  }
  // Short services still get a visible moment at the counter, unless the next customer is already called.
  if (t < Math.max(v.serveEnd, Math.min(v.serveStart + 1.4 * rate, a.nextAt))) {
    const station = plan.stations[Math.max(0, v.server) % plan.stations.length];
    if (station) return { phase: "served", spot: station.customer };
  }
  if (a.seat && t < v.leave) return { phase: "staying", spot: a.seat };
  return { phase: "leaving", spot: outside };
}

/** Where somebody comes from: the end of the shop front, or the door of the other shop. */
export const startOf = (a: Actor, plan: ShopPlan, other: number): Vec2 =>
  a.visit.from
    ? [other + plan.doorX, 1.1 + (a.visit.customer.id % 4) * 0.2]
    : [plan.width * 0.75 * a.side + plan.doorX * 0.2, 1.4 + (a.visit.customer.id % 5) * 0.22];

/** Walking route between two places, through the door and round the furniture. */
export function route(from: Vec2, to: Spot, phase: Phase, plan: ShopPlan): Vec2[] {
  const door: Vec2 = [plan.doorX, -0.45];
  const step: Vec2 = [plan.doorX, DOOR_OUTSIDE];
  const inside = from[1] < -0.2;
  const goingIn = to.at[1] < -0.2;
  const path: Vec2[] = [];
  if (inside && !goingIn) {
    if (from[0] > plan.doorX + 1.2)
      path.push([Math.max(plan.doorX + 1, -1.6), plan.style.service === "aisles" ? -0.75 : -3.95]);
    path.push(door, step);
  }
  if (!inside && goingIn) path.push(step, door);
  if (phase === "staying" && to.via) path.push(...to.via);
  if (phase === "served" && to.via) path.push(...to.via);
  if (phase === "browsing" && to.at[1] < -3.2) path.push([-0.55, -1.0], [-0.55, Math.max(to.at[1], -6.9)]);
  path.push(to.at);
  return path;
}

/** Places in the line at time `t`. People still walking in count too, so everybody heads for a place of their own. */
export function waiting(actors: Actor[], t: number, rate: number): Map<number, number> {
  const line = actors
    .filter(({ visit: v, browse }) =>
      t < v.arrive
        ? !browse && v.reason !== "closed" && t >= v.arrive - (WALK_IN + crossing(v)) * rate
        : t < v.serveStart,
    )
    .sort((a, b) => a.visit.arrive - b.visit.arrive);
  return new Map(line.map((a, i) => [a.visit.customer.id, i]));
}

/** Share of a product's daily stock still on the shelf at time `t`. */
export function stockLeft(day: DayResult, productId: string, dailyStock: number, t: number): number {
  let sold = 0;
  for (const v of day.visits) if (v.bought && v.serveStart <= t) for (const i of v.items) if (i === productId) sold++;
  return Math.max(0, 1 - sold / Math.max(1, dailyStock));
}
