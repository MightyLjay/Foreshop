import * as THREE from "three";
import { rng } from "@/engine/random";

/**
 * The neighbourhood around the shops, as plain numbers and a few large shapes.
 * The camera only ever looks from the road towards the shops, so faces that point away are left out.
 */
type V3 = [number, number, number];
export type Tone = [number, number, number];

const tones = new Map<string, Tone>();
/** Colour as light values, optionally darker or lighter. */
export function tone(hex: string, k = 1): Tone {
  let t = tones.get(hex);
  if (!t) {
    const c = new THREE.Color(hex);
    tones.set(hex, (t = [c.r, c.g, c.b]));
  }
  return k === 1 ? t : [t[0] * k, t[1] * k, t[2] * k];
}

/** Collects flat faces into one shape. Far cheaper than joining thousands of boxes. */
export class Faces {
  private p: number[] = [];
  private n: number[] = [];
  private u: number[] = [];
  private c: number[] = [];
  get triangles() {
    return this.p.length / 9;
  }

  /** Four corners as seen from outside: bottom left, bottom right, top right, top left. Two colours shade from bottom to top. */
  quad(a: V3, b: V3, c: V3, d: V3, color: Tone | [Tone, Tone], uv: [number, number, number, number] = [0, 0, 1, 1]) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const,
      f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    const nx = e[1] * f[2] - e[2] * f[1],
      ny = e[2] * f[0] - e[0] * f[2],
      nz = e[0] * f[1] - e[1] * f[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    if (nz / l < -0.6) return;
    const low = (Array.isArray(color[0]) ? color[0] : color) as Tone,
      high = (Array.isArray(color[1]) ? color[1] : color) as Tone;
    const [u0, v0, u1, v1] = uv;
    for (const [q, s, t, k] of [
      [a, u0, v0, low],
      [b, u1, v0, low],
      [c, u1, v1, high],
      [a, u0, v0, low],
      [c, u1, v1, high],
      [d, u0, v1, high],
    ] as [V3, number, number, Tone][]) {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(nx / l, ny / l, nz / l);
      this.u.push(s, t);
      this.c.push(k[0], k[1], k[2]);
    }
  }
  tri(a: V3, b: V3, c: V3, color: Tone, uv: [number, number, number, number, number, number] = [0, 0, 1, 0, 0.5, 1]) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const,
      f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const nx = e[1] * f[2] - e[2] * f[1],
      ny = e[2] * f[0] - e[0] * f[2],
      nz = e[0] * f[1] - e[1] * f[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    if (nz / l < -0.6) return;
    [a, b, c].forEach((q, i) => {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(nx / l, ny / l, nz / l);
      this.u.push(uv[i * 2]!, uv[i * 2 + 1]!);
      this.c.push(color[0], color[1], color[2]);
    });
  }
  /** Flat piece of ground, shaded from its front edge to its back edge. */
  flat(x0: number, x1: number, zFront: number, zBack: number, y: number, color: Tone | [Tone, Tone]) {
    this.quad([x0, y, zFront], [x1, y, zFront], [x1, y, zBack], [x0, y, zBack], color, [x0, -zFront, x1, -zBack]);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

/** Turns "along the front, up, outwards" into a place in the street. Facing: 0 towards the viewer, 1 right, 2 away, 3 left. */
type Place = (u: number, y: number, v: number) => V3;
export function frame(x: number, z: number, facing = 0): Place {
  const s = [0, 1, 0, -1][facing]!,
    c = [1, 0, -1, 0][facing]!;
  return (u, y, v) => [x + u * c + v * s, y, z - u * s + v * c];
}
function block(
  f: Faces,
  P: Place,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  v0: number,
  v1: number,
  color: Tone | [Tone, Tone],
  top = true,
) {
  const h = y1 - y0,
    hi = (Array.isArray(color[1]) ? color[1] : color) as Tone;
  f.quad(P(u0, y0, v1), P(u1, y0, v1), P(u1, y1, v1), P(u0, y1, v1), color, [0, 0, u1 - u0, h]);
  f.quad(P(u1, y0, v0), P(u0, y0, v0), P(u0, y1, v0), P(u1, y1, v0), color, [0, 0, u1 - u0, h]);
  f.quad(P(u1, y0, v1), P(u1, y0, v0), P(u1, y1, v0), P(u1, y1, v1), color, [0, 0, v1 - v0, h]);
  f.quad(P(u0, y0, v0), P(u0, y0, v1), P(u0, y1, v1), P(u0, y1, v0), color, [0, 0, v1 - v0, h]);
  if (top) f.quad(P(u0, y1, v1), P(u1, y1, v1), P(u1, y1, v0), P(u0, y1, v0), hi, [0, 0, u1 - u0, v1 - v0]);
}

/* Layout, in metres */

export const HOUSE = { width: 6.4, depth: 9 };
/** Blocks of two rows of houses with gardens between them. The shops stand in the front row of the middle block. */
export const BLOCK = { width: 64, across: 74, down: 47, depth: 36 };
export const COLUMNS = [-2, -1, 0, 1, 2],
  ROWS = [0, 1, 2, 3];
const TILES = 9,
  SHOP_TILE = 8;

export interface House {
  x: number;
  z: number;
  facing: 0 | 2;
  height: number;
  rise: number;
  wall: string;
  roof: string;
  gabled: boolean;
  shop: string | null;
  row: number;
  /** First and last houses show a side wall to the street. */
  end: -1 | 0 | 1;
}
const BRICK = ["#a9775f", "#b6846a", "#94695a", "#a8806c"],
  STOCK = ["#c4a98f", "#b59c85", "#cfb9a2"],
  STUCCO = ["#e8e1d3", "#dcd6ca", "#cbd5d4", "#e6d0bb", "#dedcd2", "#e6cfae"];
const SLATE = ["#59616a", "#4d545d", "#656b70"],
  CLAY = ["#8c4e3a", "#7d4a3b"];
// Never the green or the blue of the two shops.
const FASCIA = ["#6b2f3a", "#b98a35", "#2c2f33", "#7a5c48", "#a44a32", "#5f5573", "#d9d2c2"];
const DOORS = ["#6d2f2b", "#2b3136", "#a2762f", "#58606a", "#7b4a55", "#e8e2d4", "#3d3a36"];

/** The church stands behind the shops to the right, the town hall to the left. */
export const CHURCH = { column: 1, row: 1 },
  HALL = { column: -1, row: 1 };
const special = (c: number, r: number) => [CHURCH, HALL].some((s) => s.column === c && s.row === r);

export function planHouses(seed = 11): House[] {
  const next = rng(seed),
    pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const out: House[] = [];
  for (const r of ROWS)
    for (const c of COLUMNS)
      for (const facing of [0, 2] as const) {
        if (special(c, r) || (r === 0 && c === 0 && facing === 0)) continue;
        let left = 0,
          look = { height: 9, rise: 2.6, walls: BRICK, wall: "", roof: "", gabled: false };
        const count = BLOCK.width / HOUSE.width;
        // The row right behind the shops stays low, so it never climbs into the headline.
        const behind = c === 0 && r === 0;
        for (let i = 0; i < count; i++) {
          if (left-- <= 0) {
            left = 1 + Math.floor(next() * 3);
            const walls = next() < 0.5 ? BRICK : next() < 0.5 ? STOCK : STUCCO;
            look = {
              height: (next() < 0.35 && !behind ? 10.9 : 8.2) + next() * 0.7,
              rise: 2.3 + next() * 0.9,
              walls,
              wall: pick(walls),
              roof: pick(next() < 0.8 ? SLATE : CLAY),
              gabled: next() < 0.16,
            };
          }
          const u = -BLOCK.width / 2 + HOUSE.width * (i + 0.5);
          out.push({
            x: c * BLOCK.across + u,
            z: -r * BLOCK.down - (facing ? BLOCK.depth : 0),
            facing,
            row: r,
            height: look.height,
            rise: look.rise,
            wall: look.walls === STUCCO ? pick(STUCCO) : look.wall,
            roof: look.roof,
            gabled: look.gabled,
            shop: facing === 0 && r === 0 ? pick(FASCIA) : null,
            end: i === 0 ? -1 : i === count - 1 ? 1 : 0,
          });
        }
      }
  return out;
}

export interface Spot {
  x: number;
  z: number;
  size: number;
  tint: number;
}
/** Trees in gardens, along the far streets and in the churchyard. */
export function planTrees(seed = 5): Spot[] {
  const next = rng(seed),
    out: Spot[] = [];
  const add = (x: number, z: number, size: number) => out.push({ x, z, size, tint: next() });
  for (const r of ROWS)
    for (const c of COLUMNS) {
      const x0 = c * BLOCK.across,
        z0 = -r * BLOCK.down;
      if (special(c, r)) {
        const n = c === CHURCH.column ? 22 : 12;
        for (let i = 0; i < n; i++) {
          const edge = next() < 0.6,
            x = edge ? (next() < 0.5 ? -1 : 1) * (27 + next() * 3) : -28 + next() * 56,
            z = edge ? -2 - next() * 31 : next() < 0.5 ? -2.5 : -33 + next() * 2;
          add(x0 + x, z0 + z, 0.95 + next() * 0.5);
        }
        continue;
      }
      for (let i = 0; i < (r < 2 ? 9 : 6); i++) add(x0 - 29 + next() * 58, z0 - 14 - next() * 8, 0.62 + next() * 0.5);
      // Street trees in front of the houses, but the middle block has its own.
      if (c !== 0 || r > 0)
        for (let i = 0; i < 4; i++) add(x0 - 24 + i * 16 + next() * 2, z0 + 2.5, 0.7 + next() * 0.2);
    }
  return out;
}

/** The green on the other side of the road. Nothing tall stands straight in front of the shops. */
export const PARK = { front: 15.6, back: 112, half: 190, walk: 25.5 };
export function planPark(seed = 23): Spot[] {
  const next = rng(seed),
    out: Spot[] = [];
  for (let tries = 0; out.length < 64 && tries < 900; tries++) {
    const wide = next() < 0.55,
      x = (next() < 0.5 ? -1 : 1) * (15 + next() * (wide ? 45 : 130)),
      z = PARK.front + 3.5 + next() * 60;
    if (Math.abs(z - PARK.walk) < 3 || out.some((t) => Math.hypot(t.x - x, t.z - z) < 6.5)) continue;
    out.push({ x, z, size: 0.9 + next() * 0.65, tint: next() });
  }
  return out;
}

/** Lamps along the walk, none of them straight in front of the shops. */
export const PARK_LAMPS = [-86, -69, -51.5, -34.5, -17.2, 17.2, 34.5, 51.5, 69, 86].map((x): [number, number] => [
  x,
  PARK.walk - 2.2,
]);

export interface Car {
  x: number;
  z: number;
  turn: number;
  color: string;
}
const PAINTS = ["#8d9499", "#23272b", "#c9ccce", "#7c2d2a", "#39506b", "#d6d0c2", "#55604f", "#a9a39a"];
/** Parked cars. The kerb outside the shops stays free. */
export function planCars(seed = 41): Car[] {
  const next = rng(seed),
    out: Car[] = [];
  const add = (x: number, z: number, turn: number) => {
    if (next() < 0.62)
      out.push({
        x: x + (next() - 0.5) * 0.5,
        z: z + (next() - 0.5) * 0.12,
        turn: turn + (next() < 0.5 ? Math.PI : 0),
        color: PAINTS[Math.floor(next() * PAINTS.length)]!,
      });
  };
  for (const s of [-1, 1]) {
    for (let x = 48; x < 104; x += 5.6) add(s * x, 4.85, 0);
    for (let x = 21; x < 108; x += 5.6) add(s * x, 11.55, 0);
    // Along the side streets, but not where another street crosses.
    for (let z = -6; z > -84; z -= 5.8)
      if (-z % BLOCK.down < 35) add(s * (next() < 0.5 ? 34.95 : 39.05), z, Math.PI / 2);
  }
  return out;
}

/* Shapes */

export interface TownShapes {
  walls: Faces;
  roofs: Faces;
  plain: Faces;
  panes: Faces;
  lamps: Faces;
  ground: Faces;
}

function pane(t: TownShapes, P: Place, u: number, y: number, v: number, w: number, h: number, tile: number) {
  const e = 0.004;
  t.panes.quad(
    P(u - w / 2, y, v),
    P(u + w / 2, y, v),
    P(u + w / 2, y + h, v),
    P(u - w / 2, y + h, v),
    [1, 1, 1],
    [(tile + e) / TILES, 0.01, (tile + 1 - e) / TILES, 0.99],
  );
}

/** Two slopes meeting in a ridge that runs along the front. */
function roof(
  t: TownShapes,
  P: Place,
  w: number,
  front: number,
  back: number,
  eaves: number,
  rise: number,
  color: string,
  over = 0.28,
) {
  const mid = (front + back) / 2,
    half = (front - back) / 2,
    slope = Math.hypot(half, rise),
    drop = (over / half) * rise;
  t.roofs.quad(
    P(-w / 2, eaves - drop, front + over),
    P(w / 2, eaves - drop, front + over),
    P(w / 2, eaves + rise, mid),
    P(-w / 2, eaves + rise, mid),
    [tone(color, 0.86), tone(color, 1.08)],
    [0, 0, w, slope],
  );
  t.roofs.quad(
    P(w / 2, eaves - drop, back - over),
    P(-w / 2, eaves - drop, back - over),
    P(-w / 2, eaves + rise, mid),
    P(w / 2, eaves + rise, mid),
    [tone(color, 0.86), tone(color, 1.08)],
    [0, 0, w, slope],
  );
}

function chimney(t: TownShapes, P: Place, u: number, y: number, v: number, wall: string, pots: boolean) {
  block(t.walls, P, u - 0.34, u + 0.34, y - 1.9, y + 0.95, v - 0.68, v + 0.68, tone(wall, 0.88), false);
  block(t.plain, P, u - 0.42, u + 0.42, y + 0.95, y + 1.1, v - 0.76, v + 0.76, tone("#b9b1a3"));
  if (pots)
    for (const d of [-0.45, 0, 0.45])
      block(t.plain, P, u - 0.11, u + 0.11, y + 1.1, y + 1.55, v + d - 0.11, v + d + 0.11, tone("#a5603f"));
}

function house(t: TownShapes, h: House, i: number, next: () => number) {
  const P = frame(h.x, h.z, h.facing),
    w = HOUSE.width,
    d = HOUSE.depth,
    near = h.row < 2;
  const wall = tone(h.wall),
    shade: [Tone, Tone] = [tone(h.wall, 0.74), tone(h.wall)],
    stone = tone("#d6cfc1");
  const floors = h.height > 10 ? 3 : 2,
    storey = h.height / floors;
  block(t.walls, P, -w / 2, w / 2, 0, h.height, -d, 0, shade, false);
  if (h.gabled) {
    // Gable towards the street: the ridge runs front to back.
    const top = h.height + h.rise;
    for (const v of [0, -d])
      t.walls.tri(P(v ? w / 2 : -w / 2, h.height, v), P(v ? -w / 2 : w / 2, h.height, v), P(0, top, v), wall, [
        0,
        0,
        w,
        0,
        w / 2,
        h.rise,
      ]);
    for (const s of [-1, 1]) {
      const low = P((s * w) / 2, h.height, s > 0 ? 0.2 : -d),
        low2 = P((s * w) / 2, h.height, s > 0 ? -d : 0.2),
        top1 = P(0, top, s > 0 ? -d : 0.2),
        top2 = P(0, top, s > 0 ? 0.2 : -d);
      t.roofs.quad(
        low,
        low2,
        top1,
        top2,
        [tone(h.roof, 0.86), tone(h.roof, 1.08)],
        [0, 0, d, Math.hypot(w / 2, h.rise)],
      );
    }
  } else {
    roof(t, P, w, 0, -d, h.height, h.rise, h.roof);
    const s = h.facing ? -h.end : h.end;
    if (s)
      t.walls.tri(
        P((s * w) / 2, h.height, s > 0 ? 0 : -d),
        P((s * w) / 2, h.height, s > 0 ? -d : 0),
        P((s * w) / 2, h.height + h.rise, -d / 2),
        wall,
        [0, 0, d, 0, d / 2, h.rise],
      );
    // Raised walls between neighbours, as on real terraces.
    if (near) {
      const u = w / 2,
        r = h.rise + 0.22,
        y = h.height + 0.18;
      for (const s of [-1, 1])
        t.plain.quad(
          P(u - 0.13, y, s > 0 ? 0.1 : -d - 0.1),
          P(u + 0.13, y, s > 0 ? 0.1 : -d - 0.1),
          P(u + 0.13, y + r - 0.1, -d / 2),
          P(u - 0.13, y + r - 0.1, -d / 2),
          tone("#a89f92"),
        );
      t.walls.quad(
        P(u - 0.13, h.height - 0.2, 0.1),
        P(u + 0.13, h.height - 0.2, 0.1),
        P(u + 0.13, y, 0.1),
        P(u - 0.13, y, 0.1),
        wall,
      );
    }
  }
  if (h.row < 3 || i % 2) chimney(t, P, -w / 2 + 0.1, h.height + h.rise, -d / 2, h.wall, near);
  block(t.plain, P, -w / 2, w / 2, h.height - 0.26, h.height - 0.04, 0, 0.14, stone);

  const tile = () => Math.floor(next() * SHOP_TILE);
  // The side turned to the viewer: the front of one row, the garden side of the other.
  const S: Place = h.facing ? (u, y, v) => P(-u, y, -d - v) : P;
  if (h.facing) {
    for (let f = 0; f < floors; f++)
      for (const u of [-1.65, 1.5]) if (f || u > 0) pane(t, S, u, f * storey + 0.95, 0.03, 1.15, 1.65, tile());
    // Back kitchen with a lean-to roof.
    const deep = 2.6 + next() * 1.6,
      tall = next() < 0.4 && near ? 5 : 2.7;
    block(t.walls, S, -w / 2 + 0.1, -0.1, 0, tall, 0, deep, shade, false);
    t.roofs.quad(
      S(-w / 2, tall - 0.05, deep + 0.2),
      S(0, tall - 0.05, deep + 0.2),
      S(0, tall + 1, 0),
      S(-w / 2, tall + 1, 0),
      tone(h.roof, 0.95),
      [0, 0, 3.2, deep],
    );
    pane(t, S, -1.65, 0.8, deep + 0.03, 1.9, 1.55, tile());
  } else {
    for (let f = h.shop ? 1 : 0; f < floors; f++)
      for (const u of [-1.6, 1.6]) if (f || u > 0) pane(t, P, u, f * storey + 0.9, 0.04, 1.32, 1.95, tile());
    if (h.shop) {
      const c = tone(h.shop),
        dark = h.shop === "#2c2f33";
      block(t.plain, P, -w / 2 + 0.15, w / 2 - 0.15, 0, 0.55, 0, 0.1, c);
      pane(t, P, -0.55, 0.55, 0.05, 4.7, 2.1, SHOP_TILE);
      t.plain.quad(P(1.95, 0.1, 0.09), P(2.85, 0.1, 0.09), P(2.85, 2.6, 0.09), P(1.95, 2.6, 0.09), tone(h.shop, 0.7));
      block(t.plain, P, -w / 2 + 0.1, w / 2 - 0.1, 2.7, 3.35, 0, 0.22, c);
      t.plain.quad(
        P(-1.9, 2.92, 0.235),
        P(1.9, 2.92, 0.235),
        P(1.9, 3.14, 0.235),
        P(-1.9, 3.14, 0.235),
        tone(dark ? "#d8c79c" : h.shop === "#d9d2c2" ? "#4a4038" : "#efe6d2"),
      );
      if (next() < 0.55)
        for (let k = 0; k < 9; k++) {
          const a = -w / 2 + 0.35 + k * 0.63;
          t.plain.quad(
            P(a, 2.25, 1.25),
            P(a + 0.63, 2.25, 1.25),
            P(a + 0.63, 2.8, 0.22),
            P(a, 2.8, 0.22),
            k % 2 ? tone("#ece5d6") : c,
          );
        }
    } else {
      const door = tone(DOORS[Math.floor(next() * DOORS.length)]!);
      t.plain.quad(P(-2.25, 0, 0.04), P(-0.95, 0, 0.04), P(-0.95, 2.95, 0.04), P(-2.25, 2.95, 0.04), stone);
      t.plain.quad(P(-2.08, 0.1, 0.06), P(-1.12, 0.1, 0.06), P(-1.12, 2.2, 0.06), P(-2.08, 2.2, 0.06), door);
      block(t.plain, P, -2.35, -0.85, 0, 0.14, 0, 0.6, stone);
    }
  }
  // Windows in the side walls at the corners.
  if (h.end && h.row < 3) {
    const E = frame(h.x + h.end * (w / 2), h.z + (h.facing ? d / 2 : -d / 2), h.end > 0 ? 1 : 3);
    for (let f = 0; f < floors; f++)
      for (const u of [-2.4, 2.2])
        if ((f + (u > 0 ? 1 : 0)) % 3 !== 2) pane(t, E, u, f * storey + 1, 0.03, 1.15, 1.7, tile());
  }
}

/** Roofs, gardens and back streets of one block, and the ground under them. */
function grounds(t: TownShapes, c: number, r: number, next: () => number) {
  const x0 = c * BLOCK.across,
    z0 = -r * BLOCK.down,
    half = BLOCK.width / 2;
  const slab = tone("#aaa397"),
    asphalt = tone("#4d5054");
  // Street behind the block and the street to its right.
  t.ground.flat(x0 - half - 5, x0 + half + 5, z0 - 36, z0 - 38.6, 0, [tone("#aaa397", 0.5), tone("#aaa397", 0.72)]);
  t.ground.flat(x0 - half - 5, x0 + half + 5, z0 - 38.6, z0 - 44.4, -0.13, [tone("#4d5054", 0.8), asphalt]);
  t.ground.flat(x0 - half - 5, x0 + half + 5, z0 - 44.4, z0 - 47, 0, slab);
  for (const s of [-1, 1])
    t.ground.flat(x0 + s * half + (s < 0 ? -2.1 : 0), x0 + s * half + (s < 0 ? 0 : 2.1), z0, z0 - 38.6, 0.005, slab);
  if (special(c, r)) return;

  const lawn = ["#68793f", "#75884a", "#5d7039", "#7f8c52"];
  for (let i = 0; i < 10; i++) {
    const x = x0 - half + i * HOUSE.width,
      w = HOUSE.width;
    const g = lawn[Math.floor(next() * lawn.length)]!,
      g2 = lawn[Math.floor(next() * lawn.length)]!;
    // In the shade of the front row, then in the sun.
    t.ground.flat(x, x + w, z0 - 9, z0 - 12, 0.01, tone("#8d8375", 0.42));
    t.ground.flat(x, x + w, z0 - 12, z0 - 18, 0.01, [tone(g, 0.5), tone(g)]);
    t.ground.flat(x, x + w, z0 - 18, z0 - 24.5, 0.01, tone(g2));
    t.ground.flat(x, x + w, z0 - 24.5, z0 - 27, 0.01, tone("#a3988a"));
    if (r < 3) {
      const F = frame(x, z0, 0),
        wood = tone(next() < 0.6 ? "#7d6248" : "#8f5a44", 0.9);
      block(t.plain, F, -0.06, 0.06, 0, 1.7, -27, -9, wood);
      block(t.plain, F, 0, w, 0, 1.7, -18.06, -17.94, wood);
      if (next() < 0.35) {
        const u = 0.6 + next() * 3,
          v = -20.4;
        block(t.plain, F, u, u + 2, 0, 1.9, v, v + 1.9, tone("#86694c"), false);
        t.roofs.quad(
          F(u - 0.1, 1.85, v + 2.05),
          F(u + 2.1, 1.85, v + 2.05),
          F(u + 2.1, 2.25, v - 0.1),
          F(u - 0.1, 2.25, v - 0.1),
          tone("#5b5f5c"),
          [0, 0, 2.2, 2],
        );
      }
    }
  }
}

function lamp(t: TownShapes, x: number, z: number, y = 0) {
  const P = frame(x, z);
  block(t.plain, P, -0.05, 0.05, y, y + 3.5, -0.05, 0.05, tone("#22272a"), false);
  block(t.lamps, P, -0.15, 0.15, y + 3.5, y + 3.95, -0.15, 0.15, [1, 1, 1], false);
  block(t.plain, P, -0.2, 0.2, y + 3.95, y + 4.05, -0.2, 0.2, tone("#22272a"));
}

/** Four-sided or eight-sided spire. */
function spire(
  f: Faces,
  x: number,
  z: number,
  y: number,
  r: number,
  h: number,
  sides: number,
  color: string,
  wide = Math.PI / sides,
) {
  for (let i = 0; i < sides; i++) {
    const a = wide + (i / sides) * Math.PI * 2,
      b = wide + ((i + 1) / sides) * Math.PI * 2;
    f.tri(
      [x + Math.sin(a) * r, y, z + Math.cos(a) * r],
      [x + Math.sin(b) * r, y, z + Math.cos(b) * r],
      [x, y + h, z],
      tone(color, 0.9 + (i % 2) * 0.12),
      [0, 0, r, 0, r / 2, h],
    );
  }
}

function church(t: TownShapes) {
  const x0 = CHURCH.column * BLOCK.across,
    z0 = -CHURCH.row * BLOCK.down,
    half = BLOCK.width / 2;
  t.ground.flat(x0 - half, x0 + half, z0, z0 - 36, 0.01, [tone("#6c7c42"), tone("#59693a")]);
  const x = x0 - 19,
    z = z0 - 13,
    stone = "#b8ad97",
    P = frame(x, z);
  t.ground.flat(x - 1.3, x + 1.3, z0, z, 0.03, tone("#b3a68e"));
  // Tower with corner buttresses, then the spire.
  block(t.walls, P, -3, 3, 0, 16, -6, 0, [tone(stone, 0.78), tone(stone)], false);
  for (const u of [-3, 3])
    for (const v of [-6, 0])
      block(t.plain, P, u - 0.5, u + 0.5, 0, 13.5, v - 0.5, v + 0.5, [tone(stone, 0.74), tone(stone, 0.96)]);
  block(t.plain, P, -3.35, 3.35, 15.6, 16.5, -6.35, 0.35, tone(stone, 1.06));
  for (const u of [-3, 3]) for (const v of [-6, 0]) spire(t.plain, x + u, z + v, 16.5, 0.5, 2.4, 4, stone);
  spire(t.roofs, x, z - 3, 16.5, 2.9, 14, 8, "#5a636c");
  for (const y of [5.2, 11.2]) arch(t.plain, P, 0, y, 0.05, 1.3, 3.1);
  arch(t.plain, P, 0, 0, 0.06, 1.9, 3.4, "#4b3626");
  const E = frame(x + 3, z - 3, 1);
  arch(t.plain, E, 0, 11.2, 0.05, 1.3, 3.1);
  // Nave behind the tower, running to the right.
  const N = frame(x + 14, z - 1.5),
    w = 22,
    d = 10;
  block(t.walls, N, -w / 2, w / 2, 0, 7, -d, 0, [tone(stone, 0.76), tone(stone)], false);
  roof(t, N, w, 0, -d, 7, 5.6, "#59616a", 0.35);
  t.walls.tri(N(w / 2, 7, 0), N(w / 2, 7, -d), N(w / 2, 12.6, -d / 2), tone(stone), [0, 0, d, 0, d / 2, 5.6]);
  for (let i = 0; i < 6; i++) {
    const u = -w / 2 + 2 + i * 3.6;
    arch(t.plain, N, u, 1.9, 0.05, 1.2, 3.6);
    block(t.plain, N, u + 1.55, u + 2.05, 0, 6, 0, 0.75, [tone(stone, 0.74), tone(stone)]);
  }
  // Gravestones.
  const next = rng(9);
  for (let i = 0; i < 34; i++) {
    const G = frame(x0 - 8 + next() * 34, z0 - 2.5 - Math.floor(next() * 4) * 2.1);
    block(t.plain, G, -0.28, 0.28, 0, 0.75 + next() * 0.4, -0.07, 0.07, tone("#a9a496", 0.8 + next() * 0.3));
  }
  low(t, x0 - half, x0 + half, z0 - 0.3, "#9c927f");
}

/** Pointed window or doorway. */
function arch(f: Faces, P: Place, u: number, y: number, v: number, w: number, h: number, color = "#262c33") {
  const c = tone(color),
    r = tone("#cfc5b0"),
    side = h - w * 0.8;
  for (const [k, e, z] of [
    [r, 0.18, 0],
    [c, 0, 0.03],
  ] as const) {
    f.quad(
      P(u - w / 2 - e, y - e * 0.4, v + z),
      P(u + w / 2 + e, y - e * 0.4, v + z),
      P(u + w / 2 + e, y + side, v + z),
      P(u - w / 2 - e, y + side, v + z),
      k,
    );
    f.quad(
      P(u - w / 2 - e, y + side, v + z),
      P(u + w / 2 + e, y + side, v + z),
      P(u + w * 0.27, y + side + w * 0.5, v + z),
      P(u - w * 0.27, y + side + w * 0.5, v + z),
      k,
    );
    f.tri(
      P(u - w * 0.27, y + side + w * 0.5, v + z),
      P(u + w * 0.27, y + side + w * 0.5, v + z),
      P(u, y + h + e, v + z),
      k,
    );
  }
}
function low(t: TownShapes, x0: number, x1: number, z: number, color: string) {
  block(t.plain, frame(0, z), x0, x1, 0, 0.9, -0.2, 0, [tone(color, 0.8), tone(color)]);
}

/** Centre of the town hall's clock, which shows the simulated time. */
export const CLOCK_FACE = { x: HALL.column * BLOCK.across + 14, y: 17.4, z: -HALL.row * BLOCK.down - 11.35, r: 1.35 };
function hall(t: TownShapes) {
  const x0 = HALL.column * BLOCK.across,
    z0 = -HALL.row * BLOCK.down,
    half = BLOCK.width / 2,
    stone = "#d2c7ae";
  t.ground.flat(x0 - half, x0 + half, z0, z0 - 36, 0.01, [tone("#b5ab9b"), tone("#988f82")]);
  for (const s of [-1, 1]) t.ground.flat(x0 + s * 20 - 8, x0 + s * 20 + 8, z0 - 2, z0 - 9, 0.04, tone("#6b7c43"));
  const x = CLOCK_FACE.x,
    P = frame(x, z0 - 13),
    w = 27,
    d = 13;
  block(t.walls, P, -w / 2, w / 2, 0, 10.4, -d, 0, [tone(stone, 0.8), tone(stone)], false);
  block(t.plain, P, -w / 2 - 0.3, w / 2 + 0.3, 10.1, 10.9, -d, 0.35, tone(stone, 1.08));
  block(t.plain, P, -w / 2 - 0.15, w / 2 + 0.15, 4.7, 5, 0, 0.18, tone(stone, 1.05));
  roof(t, P, w, -0.4, -d, 10.9, 2.6, "#5c646b", 0);
  for (let i = 0; i < 9; i++) {
    const u = -w / 2 + 1.9 + i * 2.9;
    if (Math.abs(u) > 3.6) {
      pane(t, P, u, 1.3, 0.05, 1.5, 2.7, (i * 3) % 8);
      pane(t, P, u, 5.9, 0.05, 1.5, 2.9, (i * 5) % 8);
    }
  }
  // Columned porch with a pediment.
  for (let i = 0; i < 4; i++)
    block(t.plain, P, -3.4 + i * 2.1, -2.85 + i * 2.1, 0.5, 8.2, 1.5, 2.05, [tone(stone, 0.95), tone(stone, 1.12)]);
  block(t.plain, P, -4, 4, 0, 0.5, 0, 2.6, tone(stone, 0.95));
  block(t.plain, P, -4, 4, 8.2, 9.1, 0, 2.3, tone(stone, 1.08));
  t.plain.tri(P(-4.1, 9.1, 2.35), P(4.1, 9.1, 2.35), P(0, 10.9, 2.35), tone(stone, 1.04));
  t.plain.quad(P(-1, 0.5, 0.06), P(1, 0.5, 0.06), P(1, 4, 0.06), P(-1, 4, 0.06), tone("#4b3626"));
  // Clock tower and copper dome.
  const T = frame(x, z0 - 11.4);
  block(t.walls, T, -2.3, 2.3, 10, 19.5, -4.6, 0, [tone(stone, 0.94), tone(stone, 1.06)], false);
  block(t.plain, T, -2.6, 2.6, 19.3, 20, -4.9, 0.3, tone(stone, 1.1));
  block(t.plain, T, -2.5, 2.5, 14.4, 14.75, -4.8, 0.2, tone(stone, 1.1));
  for (let k = 0; k < 8; k++)
    for (let j = 0; j < 4; j++) {
      const a = (k / 8) * 6.2832 + 0.3927,
        b = ((k + 1) / 8) * 6.2832 + 0.3927,
        q = (n: number) => [Math.cos((n / 4) * 1.5) * 2.4, 20 + Math.sin((n / 4) * 1.5) * 2.9] as const,
        [r0, y0] = q(j),
        [r1, y1] = q(j + 1),
        cz = z0 - 13.7;
      t.plain.quad(
        [x + Math.sin(a) * r0, y0, cz + Math.cos(a) * r0],
        [x + Math.sin(b) * r0, y0, cz + Math.cos(b) * r0],
        [x + Math.sin(b) * r1, y1, cz + Math.cos(b) * r1],
        [x + Math.sin(a) * r1, y1, cz + Math.cos(a) * r1],
        tone("#6f9a86", 0.92 + (k % 2) * 0.12),
      );
    }
  block(t.plain, frame(x, z0 - 13.7), -0.09, 0.09, 22.7, 25, -0.09, 0.09, tone("#b4914f"));
}

/** The front row's roof behind its parapet, with chimneys, dormers and skylights. */
function ownRoof(t: TownShapes, top: number) {
  const P = frame(0, 0),
    n = 10,
    w = HOUSE.width,
    half = BLOCK.width / 2,
    front = -0.34,
    back = -HOUSE.depth,
    eaves = top - 0.15,
    rise = 2.35,
    mid = (front + back) / 2;
  roof(t, P, BLOCK.width, front, back, eaves, rise, "#555c65", 0);
  block(t.plain, P, -half, half, eaves + rise - 0.06, eaves + rise + 0.08, mid - 0.11, mid + 0.11, tone("#8a5a46"));
  for (let i = 0; i <= n; i++) {
    const u = -half + i * w,
      s = i === 0 ? 0.15 : i === n ? -0.15 : 0;
    const a = u + s - 0.15,
      b = u + s + 0.15;
    // Party wall: a thin prism that follows both slopes.
    t.plain.quad(
      P(a, eaves + 0.2, front),
      P(b, eaves + 0.2, front),
      P(b, eaves + rise + 0.22, mid),
      P(a, eaves + rise + 0.22, mid),
      tone("#b3aa9c"),
    );
    for (const k of [-1, 1]) {
      const x = k > 0 ? b : a,
        p = P(x, eaves - 0.1, k > 0 ? front : mid),
        q = P(x, eaves - 0.1, k > 0 ? mid : front),
        up = P(x, eaves + rise + 0.22, mid),
        f = P(x, eaves + 0.2, front);
      if (k > 0) t.walls.quad(p, q, up, f, tone("#a9775f"));
      else t.walls.quad(p, q, f, up, tone("#a9775f"));
    }
    if (i % 2 === 1 || i === 0 || i === n) chimney(t, P, u + s * 2, eaves + rise + 0.2, mid, "#a9775f", true);
  }
  for (const i of [1, 3, 6, 8]) {
    const u = -half + (i + 0.5) * w,
      v = front - 0.9;
    block(t.plain, P, u - 0.85, u + 0.85, eaves, eaves + 1.65, v - 2.6, v, tone("#6a6f74"), false);
    t.plain.quad(
      P(u - 0.95, eaves + 1.65, v + 0.12),
      P(u + 0.95, eaves + 1.65, v + 0.12),
      P(u + 0.95, eaves + 1.85, v - 2.6),
      P(u - 0.95, eaves + 1.85, v - 2.6),
      tone("#4a5057"),
    );
    pane(t, P, u, eaves + 0.42, v + 0.02, 1.3, 1.2, i % 8);
  }
  for (const i of [0, 2, 4, 5, 7, 9]) {
    const u = -half + (i + 0.5) * w + 0.6,
      k0 = 0.42,
      k1 = 0.7,
      at = (k: number, e: number): [number, number] => [eaves + rise * k + e, front + (mid - front) * k];
    const [y0, v0] = at(k0, 0.07),
      [y1, v1] = at(k1, 0.07);
    t.plain.quad(
      P(u - 0.5, y0 - 0.02, v0),
      P(u + 0.5, y0 - 0.02, v0),
      P(u + 0.5, y1 - 0.02, v1),
      P(u - 0.5, y1 - 0.02, v1),
      tone("#2d3236"),
    );
    t.plain.quad(
      P(u - 0.42, y0 + 0.04, v0),
      P(u + 0.42, y0 + 0.04, v0),
      P(u + 0.42, y1, v1),
      P(u - 0.42, y1, v1),
      tone("#8fa3b3"),
    );
  }
}

/** Everything that never moves, in six shapes. `top` is the gutter height of the shops' own row. */
export function buildTown(top: number): TownShapes {
  const t: TownShapes = {
    walls: new Faces(),
    roofs: new Faces(),
    plain: new Faces(),
    panes: new Faces(),
    lamps: new Faces(),
    ground: new Faces(),
  };
  const next = rng(77);
  planHouses().forEach((h, i) => house(t, h, i, next));
  for (const r of ROWS)
    for (const c of COLUMNS) {
      grounds(t, c, r, next);
      if (r < 3) for (let i = 0; i < 3; i++) lamp(t, c * BLOCK.across - 22 + i * 22, -r * BLOCK.down - 44.9);
      if (r === 0 && c) for (const x of [-24, -8, 8, 24]) lamp(t, c * BLOCK.across + x, 3.05);
    }
  // Side streets, from the main road to the horizon.
  for (const c of [-2, -1, 0, 1])
    t.ground.flat((c + 0.5) * BLOCK.across - 2.9, (c + 0.5) * BLOCK.across + 2.9, 3.72, -200, -0.125, tone("#4d5054"));
  t.ground.flat(-900, 900, 4, -900, -0.4, tone("#75795a"));
  for (const [x, z] of PARK_LAMPS) lamp(t, x, z);
  church(t);
  hall(t);
  ownRoof(t, top);
  return t;
}
