import { hash, rng } from "@/engine/random";
import { row } from "./views";
import { PARK } from "./layout";

/**
 * What moves in the town apart from the shops' customers: cars on the road and people on the other side of it.
 * Only numbers, no drawing. Nothing here is part of the simulation, so nobody walks on the shops' own pavement,
 * where they would look like customers who do not buy.
 */
export type Vehicle = "car" | "van";
export interface Driving {
  id: number;
  x: number;
  z: number;
  turn: number;
  kind: Vehicle;
  color: string;
}

/** How busy the streets are, from 0 to 1. Two rush hours, a steady day and a quiet night. */
export function bustle(hour: number): number {
  const hump = (at: number, wide: number) => Math.exp(-(((hour - at) / wide) ** 2));
  return Math.min(
    1,
    0.08 + 0.75 * hump(8.3, 1.4) + 0.6 * hump(12.8, 3.4) + 0.75 * hump(17.4, 1.7) + 0.25 * hump(20.5, 2),
  );
}

/** A line to drive along. Distance is measured along the main road, so cars on different lines keep their places. */
interface Track {
  from: number;
  to: number;
  at: (s: number) => { x: number; z: number; turn: number };
}
const R = 4.5,
  BEND = (R * Math.PI) / 2;
/** Traffic keeps left. The lane beside the shops runs to the right. */
export const NEAR = 6.75,
  FAR = 9.7;
const END = 188,
  SIDE = 37,
  UP = 150;
const through: Track = { from: -END, to: END, at: (s) => ({ x: s, z: NEAR, turn: 0 }) };
const back: Track = { from: -END, to: END, at: (s) => ({ x: -s, z: FAR, turn: Math.PI }) };
/** Along the main road from the left, then left into the side street before the shops. */
const turnOff: Track = {
  from: -END,
  to: -SIDE - R + BEND + UP,
  at: (s) => {
    const bend = s + SIDE + R,
      a = bend / R;
    if (bend < 0) return { x: s, z: NEAR, turn: 0 };
    if (bend < BEND) return { x: -SIDE - R + R * Math.sin(a), z: NEAR - R + R * Math.cos(a), turn: a };
    return { x: -SIDE, z: NEAR - R - (bend - BEND), turn: Math.PI / 2 };
  },
};
/** Out of the side street after the shops, then left into the main road. */
const turnIn: Track = {
  from: SIDE + R - BEND - UP,
  to: END,
  at: (s) => {
    const bend = s - (SIDE + R - BEND),
      a = bend / R;
    if (bend < 0) return { x: SIDE, z: NEAR - R + bend, turn: -Math.PI / 2 };
    if (bend < BEND) return { x: SIDE + R - R * Math.cos(a), z: NEAR - R + R * Math.sin(a), turn: a - Math.PI / 2 };
    return { x: s, z: NEAR, turn: 0 };
  },
};

const SPEED = 8;
/** Seconds between places in the traffic. Not every place is taken, and nobody is ever less than `GAP - LATE` apart. */
const GAP = 8,
  LATE = 3.6;
const PAINTS = ["#8d9499", "#23272b", "#c9ccce", "#7c2d2a", "#d6d0c2", "#a9a39a", "#59616a", "#b08a45"];
const VANS = ["#e9e6df", "#c9ccce", "#7a5c48", "#e9e6df"];
/** Vans are tall enough to hide a shop, so they turn off before they reach one. */
const LANES: { key: number; track: (n: number, kind: Vehicle) => Track; kind: (n: number) => Vehicle }[] = [
  {
    key: 1,
    kind: (n) => (n % 4 === 0 ? "van" : "car"),
    track: (n, kind) => (kind === "car" && n % 8 < 4 ? through : n % 2 ? turnOff : turnIn),
  },
  { key: 2, kind: () => "car", track: () => back },
];

export interface Traffic {
  /** Drives everybody on by `seconds`, and returns who is on the road. `hour` only decides who sets out. */
  step: (seconds: number, hour: number) => Driving[];
}
export function makeTraffic(seed = 7): Traffic {
  // Started long ago, so the road is never empty at first.
  let now = 1000;
  const out = new Map<number, boolean>();
  return {
    step(seconds, hour) {
      now += seconds;
      const list: Driving[] = [];
      for (const lane of LANES) {
        const reach = Math.ceil(END / SPEED / GAP) + 1,
          mid = Math.round(now / GAP);
        for (let i = mid - reach; i <= mid + reach; i++) {
          const id = i * 10 + lane.key,
            n = hash(seed + id, 13),
            kind = lane.kind(n),
            track = lane.track(n >>> 8, kind);
          // Everybody is timed by when they pass the middle of the street.
          const s = (now - i * GAP - ((n >>> 12) % 100) * (LATE / 100)) * SPEED;
          if (s < track.from || s > track.to) {
            out.delete(id);
            continue;
          }
          let going = out.get(id);
          if (going === undefined) out.set(id, (going = ((n >>> 4) % 1000) / 1000 < bustle(hour)));
          if (!going) continue;
          const paints = kind === "van" ? VANS : PAINTS;
          list.push({ id, ...track.at(s), kind, color: paints[(n >>> 16) % paints.length]! });
        }
      }
      return list;
    },
  };
}

type V3 = { x: number; y: number; z: number };
/** How high above the shops' pavement something may reach before it hides them. */
const LOW = 0.8,
  FRONT = 1.5;
/**
 * Whether something on the road stands between the viewer and the shops. It looks along the line from the
 * viewer's eye over the top of it, to see where that line meets the shop fronts.
 */
export function hides(eye: V3, at: { x: number; z: number }, half: number, tall: number): boolean {
  const away = eye.z - at.z;
  // Beside or behind the viewer. Nothing may pass right through them either.
  if (away < 0.5) return Math.hypot(eye.x - at.x, away) < half + 3;
  const k = (eye.z - FRONT) / away;
  if (eye.y - (eye.y - tall) * k < LOW) return false;
  // Stepping aside takes a moment, so it starts a little early.
  const x = eye.x + (at.x - eye.x) * k,
    room = 0.2 + (half + 4) * k;
  return x > row.left - room && x < row.right + room;
}

/** Somebody out for a walk, or on a park bench. */
export interface Stroller {
  seed: number;
  x: number;
  z: number;
  /** 0 faces the road's far side, as for everybody else in the street. */
  yaw: number;
  /** Metres walked so far, for the swing of the legs. */
  walked: number;
  speed: number;
  bench: boolean;
}
const HALF = 62;
/** Places on the benches in the park, beside its walk. */
const BENCHES = [-28.6, 17.1, 40.1].map((x) => ({ x, z: PARK.walk - 2.02 }));
const WALKERS = 13;

export function makeStrollers(seed = 3): { step: (seconds: number, hour: number) => Stroller[] } {
  const next = rng(seed);
  const who = (i: number, lap: number) => hash(seed * 1e6 + i * 1000 + lap, 5);
  const people = Array.from({ length: WALKERS }, (_, i) => ({
    way: next() < 0.5 ? -1 : 1,
    park: i % 5 < 2,
    speed: 1.05 + next() * 0.45,
    lane: next(),
    walked: next() * HALF * 2,
    lap: 0,
    out: next() < 0.75,
    chance: next(),
  }));
  return {
    step(seconds, hour) {
      const list: Stroller[] = [];
      people.forEach((p, i) => {
        p.walked += seconds * p.speed;
        const lap = Math.floor(p.walked / (HALF * 2));
        // Whoever reaches the end is replaced by somebody else, or by nobody when it is quiet.
        if (lap !== p.lap) {
          p.lap = lap;
          p.out = ((p.chance + lap * 0.37) % 1) * 0.9 < bustle(hour);
        }
        if (!p.out) return;
        const x = p.way * ((p.walked % (HALF * 2)) - HALF);
        if (!p.park) {
          list.push({
            seed: who(i, lap),
            x,
            z: 13.35 + p.lane * 1.5,
            yaw: (p.way * Math.PI) / 2,
            walked: p.walked,
            speed: p.speed,
            bench: false,
          });
          return;
        }
        // Around the flower bed in the middle of the walk, on the side they are on already.
        const side = p.lane < 0.5 ? -1 : 1,
          k = Math.max(0, 1 - (x / 7) ** 2),
          bow = 3 * k * k,
          steep = Math.abs(x) < 7 ? (-12 * x * k) / 49 : 0;
        list.push({
          seed: who(i, lap),
          x,
          z: PARK.walk + side * (0.5 + Math.abs(p.lane - 0.5) + bow),
          yaw: Math.atan2(p.way, p.way * side * steep),
          walked: p.walked,
          speed: p.speed,
          bench: false,
        });
      });
      BENCHES.forEach((b, i) => {
        if (bustle(hour) > 0.3 + i * 0.1)
          list.push({ seed: who(WALKERS + i, 0), ...b, yaw: 0, walked: 0, speed: 0, bench: true });
      });
      return list;
    },
  };
}
