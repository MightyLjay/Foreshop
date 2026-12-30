import type { DayResult } from "@/engine";
import { hash } from "@/engine/random";
import { castActors, CROSSING, goalAt, route, startOf, THOUGHTS, waiting, type Actor, type Goal } from "./crowd";
import { lookFor, type Look } from "./look";
import type { ShopPlan, Vec2 } from "./plan";

/**
 * Walks everybody through one shop's day. It knows nothing about drawing, so the 3D street and the
 * floor plan show the same people in the same places.
 */
export interface Thought {
  id: number;
  text: string;
  x: number;
  y: number;
  z: number;
}

/** One person on their feet or in a chair, right now. */
export interface Body {
  key: number;
  look: Look;
  x: number;
  z: number;
  yaw: number;
  path: Vec2[];
  phase: Goal["phase"];
  goalKey: string;
  stride: number;
  sit: number;
  seatHeight: number;
  speed: number;
  work: number;
  seen: boolean;
  actor: Actor | null;
  face: number;
  /** A member of staff's place behind the counter. −1 for somebody who only walks past. */
  post: number;
}

export interface Crowd {
  /** Moves everybody on by `seconds` of real time, to the time on the clock. */
  step: (seconds: number, now: { time: number; rate: number; cuts: number }) => { bodies: Body[]; thoughts: Thought[] };
  /** A customer by their number, or a member of staff by −1 minus their place. */
  find: (id: number) => Body | undefined;
}

const angle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function makeCrowd(
  day: DayResult,
  plan: ShopPlan,
  staffCount: number,
  open: { from: number; to: number } | null,
  /** The shop people may cross over from or to: how far away it is, and who ends up there. */
  other: { x: number; gone?: ReadonlySet<number> } = { x: 0 },
): Crowd {
  const actors = castActors(day, plan, other.gone);
  const bodies = new Map<number, Body>();
  let lastTime = -1,
    lastCut = 0;
  const step: Crowd["step"] = (seconds, now) => {
    const dt = Math.min(seconds, 0.05);
    const t = now.time;
    const rate = Math.max(1, now.rate);
    // A jump in time means people should already be in place, not run there.
    const jumped = lastTime < 0 || lastCut !== now.cuts || Math.abs(t - lastTime) > Math.max(240, rate * 0.5);
    lastTime = t;
    lastCut = now.cuts;

    const line = waiting(actors, t, rate);
    const here: Body[] = [];
    const bubbles: Thought[] = [];

    for (const actor of actors) {
      const v = actor.visit;
      if (t < v.arrive - 15 * rate || t > Math.max(v.leave, v.serveStart) + 16 * rate) {
        bodies.delete(v.customer.id);
        continue;
      }
      const goal = goalAt(actor, t, rate, plan, line.get(v.customer.id) ?? line.size);
      let body = bodies.get(v.customer.id);
      if (goal.phase === "away" || (goal.phase === "leaving" && (!body || jumped))) {
        if (!body || jumped) {
          bodies.delete(v.customer.id);
          continue;
        }
      }
      if (!body) {
        const start: Vec2 = jumped ? goal.spot.at : startOf(actor, plan, other.x);
        body = makeBody(v.customer.seed, start, goal, actor);
        bodies.set(v.customer.id, body);
      }
      steer(body, goal, dt, rate, plan, jumped);
      if (goal.phase === "leaving" && body.path.length === 0) {
        bodies.delete(v.customer.id);
        continue;
      }
      if (goal.phase === "deciding" && v.reason && bubbles.length < 5) {
        bubbles.push({ id: v.customer.id, text: THOUGHTS[v.reason], x: body.x, y: 2.02 * body.look.scale, z: body.z });
      }
      // On the pavement between the two doors.
      if (v.from && goal.phase === "entering" && body.z > 0.4 && bubbles.length < 5)
        bubbles.push({
          id: v.customer.id,
          text: CROSSING[v.because ?? "taste"],
          x: body.x,
          y: 2.02 * body.look.scale,
          z: body.z,
        });
      here.push(body);
    }

    const onShift = open !== null && t >= open.from * 3600 - 900 && t <= open.to * 3600 + 900;
    if (onShift) {
      for (let s = 0; s < Math.min(staffCount, plan.stations.length); s++) {
        const id = -1 - s;
        const station = plan.stations[s];
        if (!station) continue;
        const busy = actors.some((x) => x.visit.server === s && x.visit.serveStart <= t && t < x.visit.serveEnd);
        let body = bodies.get(id);
        if (!body) {
          body = makeBody(hash(s * 31 + 7, 81), station.staff.at, { phase: "served", spot: station.staff }, null);
          body.look = { ...body.look, top: "#e9e6df", legs: "#26282c", skirt: false, bag: false };
          body.post = s;
          bodies.set(id, body);
        }
        const sway = busy ? Math.sin(t / 22 + s) * 0.22 : 0;
        const along = Math.abs(Math.sin(station.staff.face)) > 0.5;
        const spot = {
          ...station.staff,
          at: [station.staff.at[0] + (along ? 0 : sway), station.staff.at[1] + (along ? sway : 0)] as Vec2,
        };
        steer(body, { phase: "served", spot }, dt, 1, plan, jumped);
        body.work += ((busy ? 1 : 0) - body.work) * Math.min(1, dt * 5);
        here.push(body);
      }
    } else for (let s = 0; s < 12; s++) bodies.delete(-1 - s);

    // Keep standing people at arm's length, so nobody is ever inside anybody else.
    for (let i = 0; i < here.length; i++)
      for (let j = i + 1; j < here.length; j++) {
        const m = here[i]!,
          n = here[j]!;
        if (m.sit > 0.3 || n.sit > 0.3 || !m.actor || !n.actor) continue;
        const dx = n.x - m.x,
          dz = n.z - m.z,
          d = Math.hypot(dx, dz);
        if (d >= 0.5) continue;
        const push = (0.5 - d) * 0.5 * (jumped ? 1 : Math.min(1, dt * 5));
        const [ux, uz] = d > 0.01 ? [dx / d, dz / d] : [1, 0];
        m.x -= ux * push;
        m.z -= uz * push * 0.4;
        n.x += ux * push;
        n.z += uz * push * 0.4;
      }
    return { bodies: here, thoughts: bubbles };
  };
  return { step, find: (id) => bodies.get(id) };
}

function makeBody(seed: number, at: Vec2, goal: Goal, actor: Actor | null): Body {
  return {
    key: seed,
    look: lookFor(hash(seed, 3)),
    x: at[0],
    z: at[1],
    yaw: goal.spot.face,
    path: [],
    phase: goal.phase,
    goalKey: "",
    stride: (seed % 100) / 16,
    sit: 0,
    seatHeight: 0.46,
    speed: 0,
    work: 0,
    seen: true,
    actor,
    face: goal.spot.face,
    post: 0,
  };
}

/** Somebody in the town who has nothing to do with either shop. */
export const passer = (seed: number): Body => ({
  ...makeBody(seed, [0, 0], { phase: "away", spot: { at: [0, 0], face: 0 } }, null),
  post: -1,
});

function steer(body: Body, goal: Goal, dt: number, rate: number, plan: ShopPlan, jumped: boolean) {
  const key = `${goal.phase}:${goal.spot.at[0].toFixed(2)},${goal.spot.at[1].toFixed(2)}`;
  if (key !== body.goalKey) {
    body.goalKey = key;
    body.path = jumped ? [] : route([body.x, body.z], goal.spot, goal.phase, plan);
    if (jumped) {
      body.x = goal.spot.at[0];
      body.z = goal.spot.at[1];
      body.yaw = goal.spot.face;
    }
    body.phase = goal.phase;
  }
  // Stand up before walking off.
  const walking = body.path.length > 0;
  if (walking && body.sit > 0.15) {
    body.sit = Math.max(0, body.sit - dt * 4);
    return;
  }
  const top = Math.min(9, 1.75 + Math.sqrt(rate) * 0.16);
  let budget = top * dt;
  let moved = 0;
  while (body.path.length && budget > 0) {
    const next = body.path[0]!;
    const dx = next[0] - body.x,
      dz = next[1] - body.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.02) body.face = Math.atan2(dx, dz);
    const step = Math.min(d, budget);
    if (d > 0) {
      body.x += (dx / d) * step;
      body.z += (dz / d) * step;
    }
    budget -= step;
    moved += step;
    if (d - step < 0.015) body.path.shift();
    else break;
  }
  body.speed += ((dt > 0 ? moved / dt : 0) - body.speed) * Math.min(1, dt * 12);
  body.stride += (moved / 0.72) * Math.PI;
  const face = body.path.length ? body.face : goal.spot.face;
  body.yaw += angle(body.yaw, face) * Math.min(1, dt * 9);
  const sit = !body.path.length && goal.spot.sit ? 1 : 0;
  body.seatHeight = goal.spot.seatHeight ?? body.seatHeight;
  body.sit = jumped ? sit : body.sit + (sit - body.sit) * Math.min(1, dt * 5);
}
