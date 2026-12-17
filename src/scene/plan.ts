import type { GoodsKind, ShopStyle } from "@/insight/style";
import { COLORS, displayModel, pick } from "./wares";

/**
 * A shop plan says where everything stands. It is plain data, so a plan can be built by code,
 * chosen by a person or suggested by a language model, and always be checked before drawing.
 * Units are metres. The shopfront is at z = 0, indoors is negative z, the street is positive z.
 */
export type Vec2 = [x: number, z: number];

export interface Spot {
  at: Vec2;
  face: number;
  sit?: boolean;
  via?: Vec2[];
  seatHeight?: number;
}
export interface Station {
  customer: Spot;
  staff: Spot;
}
export interface Prop {
  model: string;
  at: [number, number, number];
  turn?: number;
  scale?: number;
  color?: string;
}
export interface CounterBox {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  glass?: boolean;
}
export interface Goods {
  product: number;
  model: string;
  scale: number;
  spots: [number, number, number, number?][];
  colors?: readonly string[];
}
/** A product that is prepared in advance, so it stands on display and can run out. */
export interface Stocked {
  index: number;
  name: string;
}

export interface ShopPlan {
  width: number;
  depth: number;
  height: number;
  doorX: number;
  style: ShopStyle;
  counters: CounterBox[];
  stations: Station[];
  queue: Vec2[];
  seats: Spot[];
  /** Framed prints on the side walls. */
  prints: { side: -1 | 1; z: number; y?: number; print: number; size?: number }[];
  browse: Spot[];
  props: Prop[];
  goods: Goods[];
  lamps: Vec2[];
  board: { x: number; y: number; z: number; w: number; h: number };
}

export const MAX_VISIBLE_STAFF = 6;
/** Seats that fit inside, and on the pavement in front. */
export const ROOM = { inside: 16, outside: 10 } as const;
const ALL = ROOM.inside + ROOM.outside;
/** Seats kept free on the pavement, so a change that adds some can show them. */
const SPARE = 6;

/**
 * How many seats to draw. Today's shop shows all of its seats, up to what fits with a few to spare. A change then
 * adds or removes exactly as many as it says, as far as there is space.
 */
export const seatsShown = (today: number, now: number) =>
  Math.max(0, Math.min(ALL, Math.min(ALL - SPARE, today) + now - today));

const FRONT = 0; // facing the street
const BACK = Math.PI; // facing the back wall
const LEFT = -Math.PI / 2;
const RIGHT = Math.PI / 2;

export function buildPlan(style: ShopStyle, staff: number, seats: number, stocked: Stocked[] = []): ShopPlan {
  const n = Math.max(1, Math.min(MAX_VISIBLE_STAFF, staff));
  if (style.service === "aisles") return aisles(style, n, stocked);
  if (style.service === "chairs") return chairs(style, n);
  return counter(style, n, seats, stocked);
}

const plants = (count: number, spots: Prop[]) => spots.slice(0, Math.max(0, Math.min(spots.length, count)));

function counter(style: ShopStyle, n: number, seatCount: number, stocked: Stocked[]): ShopPlan {
  const kind = style.goods ?? "bakery";
  const width = 8.4,
    depth = 7.4;
  const cz = -5.15; // middle of the counter
  const left = -1.9;
  const right = 3.75;
  const gap = Math.min(1.25, 3.4 / Math.max(1, n - 1 || 1));
  const stations: Station[] = Array.from({ length: n }, (_, i) => ({
    customer: { at: [-1.25 + i * gap, cz + 0.78], face: BACK },
    staff: { at: [-1.25 + i * gap, cz - 0.75], face: FRONT },
  }));

  const sets: Vec2[] = [
    [0.35, -1.35],
    [1.95, -1.35],
    [3.5, -1.35],
    [1.15, -3.05],
    [2.85, -3.05],
  ];
  const props: Prop[] = [];
  const seats: Spot[] = [];
  for (const [x, z] of sets) {
    if (seats.length >= seatCount) break;
    props.push({ model: "outdoor_table_chair_set_01", at: [x, 0, z] });
    seats.push(
      {
        at: [x, z + 0.62],
        face: BACK,
        sit: true,
        seatHeight: 0.46,
        via: [
          [x - 0.72, -3.95],
          [x - 0.72, z + 0.62],
        ],
      },
      {
        at: [x, z - 0.6],
        face: FRONT,
        sit: true,
        seatHeight: 0.46,
        via: [
          [x - 0.72, -3.95],
          [x - 0.72, z - 0.6],
        ],
      },
    );
  }

  // Stools at a ledge along the wall, out of the way of the line.
  const sit = (at: Vec2, face: number, via: Vec2[], seatHeight = 0.46): Spot => ({
    at,
    face,
    sit: true,
    seatHeight,
    via,
  });
  const stools = [-1.85, -2.5, -3.15, -3.8];
  if (seats.length < seatCount) props.push({ model: "@ledge", at: [-4.03, 0, -2.83], turn: RIGHT });
  for (const z of stools) {
    if (seats.length >= seatCount) break;
    props.push({ model: "@stool", at: [-3.62, 0, z] });
    seats.push(
      sit(
        [-3.62, z],
        LEFT,
        [
          [-2.3, -3.95],
          [-3.1, z],
        ],
        0.72,
      ),
    );
  }

  // A table in the corner beside the counter.
  if (seats.length < seatCount) {
    const x = -2.85,
      z = -6.0;
    props.push({ model: "outdoor_table_chair_set_01", at: [x, 0, z] });
    for (const [dz, face] of [
      [0.62, BACK],
      [-0.6, FRONT],
    ] as const)
      if (seats.length < seatCount)
        seats.push(
          sit([x, z + dz], face, [
            [-2.05, -4.55],
            [-2.05, z + dz],
          ]),
        );
  }

  // The rest sit at the kerb, where people can still walk past the window.
  for (const x of [2.7, 0.85, -1.0]) {
    if (seats.length >= seatCount) break;
    const z = 2.72,
      out: Vec2 = [x - 0.78, 1.75];
    props.push({ model: "outdoor_table_chair_set_01", at: [x, 0, z] });
    seats.push(
      { at: [x, z - 0.6], face: FRONT, sit: true, seatHeight: 0.46, via: [out, [x - 0.78, z - 0.6]] },
      { at: [x, z + 0.62], face: BACK, sit: true, seatHeight: 0.46, via: [out, [x - 0.78, z + 0.62]] },
    );
  }

  // Benches under the window, facing the street.
  for (const x of [0.3, 2.0]) {
    if (seats.length >= seatCount) break;
    props.push({ model: "@bench", at: [x, 0, 0.42] });
    for (const dx of [-0.35, 0.35])
      if (seats.length < seatCount) seats.push(sit([x + dx, 0.5], FRONT, [[x + dx, 1.35]], 0.45));
  }

  // Up to four products share the glass case, each with its own section.
  const rows = (x: number, across: number, deep: number, gapX: number, gapZ: number, levels: number[]) => {
    const out: [number, number, number, number?][] = [];
    for (const y of levels)
      for (let r = 0; r < deep; r++)
        for (let c = 0; c < across; c++)
          out.push([x + (c - (across - 1) / 2) * gapX, y, cz + 0.12 - r * gapZ, ((c * 7 + r * 3) % 5) * 0.12 - 0.2]);
    return out;
  };
  const LOW = 0.95,
    HIGH = 1.2;
  const show: Record<string, (x: number) => [number, number, number, number?][]> = {
    croissant: (x) => rows(x, 3, 2, 0.21, 0.17, [LOW, HIGH]),
    hamburger_buns: (x) => rows(x, 1, 2, 0.4, 0.17, [LOW, HIGH]),
    carrot_cake: (x) => rows(x, 2, 1, 0.27, 0, [LOW, HIGH]),
    strawberry_chocolate_cake: (x) => rows(x, 2, 1, 0.27, 0, [LOW, HIGH]),
    wine_bottles_01: (x) => [[x - 0.3, LOW, cz + 0.1]],
  };
  const cased = kind === "ices" ? [] : stocked.slice(0, 4);
  const goods: Goods[] = cased.map((s, i) => {
    const model = displayModel(
      s.name,
      ["croissant", "carrot_cake", "hamburger_buns", "strawberry_chocolate_cake"][i] ?? "croissant",
    );
    return { product: s.index, model, scale: 1, spots: (show[model] ?? show.croissant!)(1.33 + i * 0.68) };
  });
  const glass = cased.length > 0 || kind === "ices";
  const behind = -depth + 0.32;
  const extras: Prop[] = [];
  if (kind === "ices")
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 10; c++)
        extras.push({
          model: "@tub",
          at: [1.18 + c * 0.265, LOW, cz + 0.13 - r * 0.25],
          color: pick(COLORS.ices, c + r * 3),
        });
  if (kind === "tea" || kind === "ices")
    for (let i = 0; i < 9; i++)
      extras.push({ model: "@jar", at: [1.1 + i * 0.21, 0.92, behind], color: pick(COLORS.jars, i) });
  if (kind === "meals") extras.push({ model: "@hood", at: [-0.9, 0, behind] });
  if (kind === "bottles") {
    extras.push({ model: "@taps", at: [1.5, 1.06, cz] }, { model: "@taps", at: [2.6, 1.06, cz] });
    for (const y of [1.45, 1.9, 2.35]) {
      extras.push({ model: "@shelf", at: [-0.95, y, -depth + 0.14] });
      for (let i = 0; i < 3; i++)
        extras.push({ model: "wine_bottles_01", at: [-2.0 + i * 0.72, y + 0.018, -depth + 0.15] });
    }
  }
  if (kind === "bakery")
    extras.push(
      { model: "tea_set_01", at: [1.9, 0.92, behind], scale: 0.85 },
      { model: "vintage_electric_kettle", at: [2.75, 0.92, behind], turn: 0.5 },
      { model: "wicker_basket_01", at: [3.35, 0.92, behind] },
    );
  if (kind === "bakery" || kind === "tea" || kind === "ices")
    for (const [level, y] of [1.95, 2.36].entries()) {
      extras.push({ model: "@shelf", at: [-1.75, y, -depth + 0.14] });
      for (let i = 0; i < 6; i++)
        if ((i + level) % 4 !== 3)
          extras.push({
            model: (i + level) % 3 === 2 ? "@tin" : "@jar",
            at: [-2.68 + i * 0.36, y + 0.018, -depth + 0.15],
            color: pick(COLORS.jars, i + level * 2),
          });
      extras.push({ model: "potted_plant_04", at: [level ? -2.35 : -0.9, y + 0.018, -depth + 0.16], scale: 0.8 });
    }
  if (!glass && kind !== "bottles")
    for (let i = 0; i < 3; i++) extras.push({ model: "wicker_basket_01", at: [1.5 + i * 0.7, 1.06, cz] });

  return {
    width,
    depth,
    height: 3.35,
    doorX: -3.0,
    style,
    counters: [
      ...(glass
        ? [
            { x: (left + 0.95) / 2, z: cz, w: 0.95 - left, d: 0.68, h: 1.06 },
            { x: (0.95 + right) / 2, z: cz, w: right - 0.95, d: 0.68, h: 0.94, glass: true },
          ]
        : [{ x: (left + right) / 2, z: cz, w: right - left, d: 0.68, h: 1.06 }]),
      { x: 0.95, z: -depth + 0.34, w: 5.7, d: 0.6, h: 0.92 },
    ],
    stations,
    queue: [
      [-1.9, cz + 1.45],
      [-2.6, -3.1],
      [-3.0, -0.7],
      [-3.0, 0.75],
      [-1.9, 1.2],
      [4.0, 1.2],
    ],
    seats,
    browse: [],
    props: [
      ...props,
      { model: "CashRegister_01", at: [-0.62, 1.06, cz], turn: BACK, scale: 0.62 },
      ...extras,
      { model: "wall_clock", at: [-3.1, 2.45, -depth + 0.03] },
      ...plants(style.greenery, [
        { model: "potted_plant_01", at: [-3.75, 0, -6.7] },
        { model: "potted_plant_02", at: [3.75, 0, -4.15], scale: 0.9 },
        { model: "potted_plant_04", at: [-1.65, 1.06, cz - 0.05] },
        { model: "potted_plant_02", at: [-3.7, 0, -5.2], scale: 0.8 },
      ]),
    ],
    goods,
    lamps: [
      [-0.9, cz],
      [0.6, cz],
      [2.1, cz],
      [3.5, cz],
      [1.2, -2.2],
      [3.0, -2.2],
    ],
    prints: [
      { side: 1, z: -2.05, print: 0 },
      { side: 1, z: -2.95, print: 2 },
      { side: 1, z: -3.85, print: 1 },
      { side: -1, z: -2.3, print: 3, size: 1.1 },
      { side: -1, z: -3.5, print: 1, size: 1.1 },
    ],
    board: { x: 1.85, y: 1.88, z: -depth + 0.06, w: 3.0, h: 1.0 },
  };
}

function aisles(style: ShopStyle, n: number, stocked: Stocked[]): ShopPlan {
  const kind = style.goods ?? "food";
  const width = 8.4,
    depth = 8.2;
  const gap = Math.min(1.05, 4.6 / n);
  const stations: Station[] = Array.from({ length: n }, (_, i) => ({
    customer: { at: [-1.7, -1.75 - i * gap], face: LEFT },
    staff: { at: [-3.45, -1.75 - i * gap], face: RIGHT },
  }));
  const long = 0.75 + n * gap;
  const props: Prop[] = [
    { model: "CashRegister_01", at: [-2.6, 0.95, -1.75], turn: LEFT, scale: 0.6 },
    ...(n > 2
      ? [
          {
            model: "CashRegister_01",
            at: [-2.6, 0.95, -1.75 - 2 * gap] as [number, number, number],
            turn: LEFT,
            scale: 0.6,
          },
        ]
      : []),
  ];
  // Wall and gondola shelving, filled with tins, bottles and cleaning goods.
  const shelf = (x: number, z: number, turn: number) => {
    if (kind !== "food") {
      props.push(...display(kind, x, z, turn));
      return;
    }
    props.push({ model: "steel_frame_shelves_01", at: [x, 0, z], turn, scale: 0.1 });
    const cos = Math.cos(turn),
      sin = Math.sin(turn);
    const goods = ["long_life_food", "wine_bottles_01", "multi_cleaner_bottle"];
    [0.42, 0.84, 1.26, 1.7].forEach((y, level) => {
      const kind = goods[(level + Math.round(Math.abs(x * 3 + z))) % goods.length] ?? "long_life_food";
      const items =
        kind === "multi_cleaner_bottle"
          ? [-0.4, -0.28, -0.16, -0.04, 0.08, 0.2, 0.32, 0.44]
          : kind === "wine_bottles_01"
            ? [-0.42, -0.36]
            : [-0.22, 0.28];
      for (const o of items)
        for (const dz of kind === "wine_bottles_01" ? [0.08] : [-0.08, 0.09]) {
          props.push({ model: kind, at: [x + o * cos + dz * sin, y, z - o * sin + dz * cos], turn });
        }
    });
  };
  for (let i = 0; i < 4; i++) shelf(-0.9 + i * 1.22, -depth + 0.36, 0);
  for (let i = 0; i < 3; i++) shelf(width / 2 - 0.34, -6.4 + i * 1.22, LEFT);
  for (let i = 0; i < 2; i++) {
    shelf(0.75, -5.6 + i * 1.22, LEFT);
    shelf(1.3, -5.6 + i * 1.22, RIGHT);
  }

  const fruit = ["food_apple_01", "lemon", "food_avocado_01", "yellow_onion", "sweet_potato", "bananas"];
  const crate = (i: number): Goods => {
    const x = 0.55 + (i % 3) * 0.95,
      z = -1.55 + Math.floor(i / 3) * -0.62;
    const model = fruit[i] ?? "lemon";
    const big = model === "bananas";
    const spots: [number, number, number, number?][] = [];
    for (let r = 0; r < (big ? 2 : 4); r++)
      for (let c = 0; c < (big ? 1 : 7); c++)
        spots.push([
          x - 0.33 + (big ? 0.33 : c * 0.11),
          0.98 - Math.floor(i / 3) * -0.1 + (r % 2) * 0.012,
          z - 0.18 + r * (big ? 0.22 : 0.11),
          (c * 5 + r * 3) % 6,
        ]);
    return { product: stocked[1]?.index ?? stocked[0]?.index ?? 2, model, scale: 1, spots };
  };
  const bread: [number, number, number, number?][] = [];
  for (let i = 0; i < 8; i++)
    bread.push([-2.75 + (i % 2) * 0.42 - 0.2, 0.98 + Math.floor(i / 4) * 0.07, -long - 0.95 - (i % 4) * 0.15]);
  const table: Goods[] =
    kind === "food"
      ? [
          ...fruit.map((_, i) => crate(i)),
          { product: stocked[0]?.index ?? 0, model: "hamburger_buns", scale: 1, spots: bread },
        ]
      : tableOf(kind, stocked, long);

  return {
    width,
    depth,
    height: 3.5,
    doorX: -3.0,
    style,
    counters: [
      { x: -2.6, z: -0.95 - long / 2, w: 0.72, d: long, h: 0.95 },
      { x: 1.5, z: -1.86, w: 2.95, d: 1.3, h: 0.92 },
      { x: -2.75, z: -long - 1.2, w: 1.1, d: 0.8, h: 0.92 },
    ],
    stations,
    queue: [
      [-1.1, -1.9],
      [-1.1, -4.9],
      [-0.2, -5.5],
      [-0.2, -2.9],
      [3.3, -2.9],
      [3.3, -4.6],
    ],
    seats: [],
    browse: [
      { at: [0.5, -0.75], face: BACK },
      { at: [1.5, -0.75], face: BACK },
      { at: [2.4, -0.75], face: BACK },
      { at: [0.9, -2.95], face: FRONT },
      { at: [2.2, -2.95], face: FRONT },
      { at: [-0.6, -7.1], face: BACK },
      { at: [0.8, -7.1], face: BACK },
      { at: [2.1, -7.1], face: BACK },
      { at: [2.9, -6.0], face: RIGHT },
      { at: [2.9, -4.4], face: RIGHT },
      { at: [0.0, -4.9], face: RIGHT },
      { at: [2.1, -5.2], face: LEFT },
      { at: [-2.0, -long - 1.2], face: LEFT },
    ],
    props: [
      ...props,
      ...plants(style.greenery, [
        { model: "potted_plant_01", at: [3.75, 0, -0.65], scale: 0.9 },
        { model: "potted_plant_02", at: [-3.7, 0, -7.6], scale: 0.9 },
      ]),
    ],
    goods: table,
    lamps: [
      [-2.6, -1.7],
      [1.5, -1.8],
      [2.0, -4.6],
      [-0.4, -4.6],
      [0.6, -7.0],
      [2.9, -7.0],
    ],
    prints: [
      { side: -1, z: -2.6, print: 2, size: 1.1 },
      { side: -1, z: -3.7, print: 0, size: 1.1 },
    ],
    board: { x: -2.75, y: 1.86, z: -depth + 0.06, w: 2.5, h: 1.0 },
  };
}

/** One section of shelving or rail, filled with what the shop sells. */
function display(kind: GoodsKind, x: number, z: number, turn: number): Prop[] {
  const cos = Math.cos(turn),
    sin = Math.sin(turn),
    seed = Math.round(Math.abs(x * 13 + z * 7));
  const put = (
    model: string,
    along: number,
    y: number,
    out: number,
    color?: string,
    extraTurn = 0,
    scale = 1,
  ): Prop => ({
    model,
    at: [x + along * cos + out * sin, y, z - along * sin + out * cos],
    turn: turn + extraTurn,
    scale,
    ...(color ? { color } : {}),
  });
  const levels = [0.075, 0.435, 0.795, 1.155, 1.515];
  if (kind === "clothes") {
    return [
      put("@rail", 0, 0, 0.05),
      ...Array.from({ length: 11 }, (_, i) =>
        put(
          "@garment",
          -0.46 + i * 0.092,
          1.44,
          0.05,
          pick(COLORS.clothes, seed + Math.floor(i / 2)),
          1.25 + (i % 3) * 0.06,
        ),
      ),
    ];
  }
  if (kind === "boxes") {
    const out: Prop[] = [put("steel_frame_shelves_01", 0, 0, 0, undefined, 0, 0.1)];
    [0.42, 0.84, 1.26, 1.7].forEach((y, l) => {
      if ((l + seed) % 2)
        for (let i = 0; i < 3; i++) out.push(put("@box", -0.33 + i * 0.33, y, 0, pick(COLORS.tins, seed + l + i)));
      else
        for (let i = 0; i < 5; i++)
          for (const d of [-0.08, 0.09])
            out.push(put("@tin", -0.36 + i * 0.18, y, d, pick(COLORS.tins, seed + l + Math.floor(i / 2))));
    });
    return out;
  }
  const out: Prop[] = [put("@case", 0, 0, 0)];
  levels.forEach((y, l) => {
    if (kind === "books") {
      for (let i = 0; i < 26; i++)
        if ((i * 5 + l * 3 + seed) % 17)
          out.push(
            put(
              "@book",
              -0.5 + i * 0.0395,
              y,
              0.02,
              pick(COLORS.books, seed + l + Math.floor(i / 3) + (i % 2)),
              0,
              0.92 + ((i * 3 + l) % 5) * 0.04,
            ),
          );
    } else if (kind === "plants") {
      for (let i = 0; i < 4; i++)
        out.push(
          put(
            (i + l) % 3 ? "potted_plant_04" : "ceramic_vase_01",
            -0.39 + i * 0.26,
            y,
            0,
            undefined,
            i,
            (i + l) % 3 ? 0.95 : 0.75,
          ),
        );
    } else {
      for (let i = 0; i < 4; i++) {
        const what = ["@gift", "ceramic_vase_01", "@jar", "@bookflat"][(i + l + seed) % 4]!;
        out.push(
          put(
            what,
            -0.39 + i * 0.26,
            y,
            0.02,
            pick(COLORS.gifts, i + l + seed),
            0.1 * (i % 3),
            what === "ceramic_vase_01" ? 0.7 : what === "@gift" ? 0.95 : 1.1,
          ),
        );
      }
    }
  });
  return out;
}

/** The table inside the window and the one beside the till. */
function tableOf(kind: GoodsKind, stocked: Stocked[], long: number): Goods[] {
  type At = [number, number, number, number?];
  const front: At[] = [],
    side: At[] = [];
  const grid = (
    into: At[],
    x: number,
    y: number,
    z: number,
    cols: number,
    rows: number,
    gx: number,
    gz: number,
    high: number,
    gy: number,
  ) => {
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        for (let h = 0; h < Math.max(1, high - ((r + c * 2) % 3)); h++)
          into.push([x + c * gx, y + h * gy, z - r * gz, ((c + r * 2 + h) % 4) * 0.07 - 0.1]);
  };
  const sideZ = -long - 0.98;
  const made: Record<string, { model: string; colors?: readonly string[]; front: () => void; side: () => void }> = {
    books: {
      model: "@bookflat",
      colors: COLORS.books,
      front: () => grid(front, 0.3, 0.92, -1.45, 10, 3, 0.26, 0.36, 6, 0.035),
      side: () => grid(side, -3.1, 0.92, sideZ, 4, 2, 0.24, 0.34, 5, 0.035),
    },
    clothes: {
      model: "@cloth",
      colors: COLORS.clothes,
      front: () => grid(front, 0.4, 0.92, -1.5, 7, 3, 0.37, 0.34, 7, 0.037),
      side: () => grid(side, -3.05, 0.92, sideZ, 3, 2, 0.34, 0.34, 6, 0.037),
    },
    plants: {
      model: "@bouquet",
      colors: COLORS.flowers,
      front: () => grid(front, 0.35, 0.92, -1.45, 8, 3, 0.33, 0.36, 1, 0),
      side: () => grid(side, -3.05, 0.92, sideZ, 3, 2, 0.32, 0.34, 1, 0),
    },
    boxes: {
      model: "@tin",
      colors: COLORS.tins,
      front: () => grid(front, 0.35, 0.92, -1.45, 13, 4, 0.19, 0.26, 3, 0.17),
      side: () => grid(side, -3.1, 0.92, sideZ, 5, 3, 0.18, 0.2, 2, 0.17),
    },
    gifts: {
      model: "@gift",
      colors: COLORS.gifts,
      front: () => grid(front, 0.4, 0.92, -1.48, 8, 3, 0.32, 0.36, 2, 0.145),
      side: () => grid(side, -3.05, 0.92, sideZ, 3, 2, 0.32, 0.34, 2, 0.145),
    },
  };
  const m = made[kind] ?? made.gifts!;
  m.front();
  m.side();
  const colors = m.colors ? { colors: m.colors } : {};
  return [
    { product: stocked[0]?.index ?? 0, model: m.model, scale: 1, spots: front, ...colors },
    { product: stocked[1]?.index ?? stocked[0]?.index ?? 0, model: m.model, scale: 1, spots: side, ...colors },
  ];
}

function chairs(style: ShopStyle, n: number): ShopPlan {
  const width = 8.4,
    depth = 7.4;
  const gap = Math.min(1.75, 5.6 / n);
  const props: Prop[] = [];
  const stations: Station[] = Array.from({ length: n }, (_, i) => {
    const z = -1.75 - i * Math.min(gap, 1.5);
    const row = n <= 4;
    const at: Vec2 = row ? [2.55, z] : [-2.2 + i * 1.15, -5.6];
    const face = row ? RIGHT : BACK;
    props.push({ model: "BarberShopChair_01", at: [at[0], 0, at[1]], turn: face });
    props.push(
      row
        ? { model: "ornate_mirror_01", at: [width / 2 - 0.04, 1.72, z], turn: LEFT, scale: 1.45 }
        : { model: "ornate_mirror_01", at: [at[0], 1.72, -depth + 0.04], scale: 1.35 },
    );
    return {
      customer: { at, face, sit: true, seatHeight: 0.56, via: row ? [[1.5, z]] : [[at[0], -4.3]] },
      staff: { at: row ? [1.78, z + 0.28] : [at[0] + 0.28, -4.85], face: row ? RIGHT : BACK },
    };
  });
  const row = n <= 4;
  return {
    width,
    depth,
    height: 3.35,
    doorX: -3.0,
    style,
    counters: [
      { x: -2.3, z: -5.4, w: 1.9, d: 0.62, h: 1.05 },
      ...(row
        ? [
            {
              x: width / 2 - 0.2,
              z: -1.75 - ((n - 1) * Math.min(gap, 1.5)) / 2,
              w: 0.36,
              d: Math.max(1.2, n * 1.42),
              h: 0.82,
            },
          ]
        : []),
    ],
    stations,
    // Waiting customers use the sofas first, then stand.
    queue: [
      [-1.3, -2.1],
      [-1.3, -3.9],
      [0.2, -4.3],
      [0.2, -1.0],
      [-2.2, -0.8],
      [-3.0, 0.8],
      [3.5, 1.0],
    ],
    seats: [],
    browse: [],
    props: [
      ...props,
      { model: "sofa_02", at: [-3.55, 0, -3.15], turn: RIGHT },
      { model: "modern_arm_chair_01", at: [-0.4, 0, -6.4], turn: 0.4 },
      { model: "CashRegister_01", at: [-2.7, 1.05, -5.4], scale: 0.55 },
      { model: "ceramic_vase_01", at: [-1.75, 1.05, -5.4] },
      { model: "wall_clock", at: [0.2, 2.4, -depth + 0.03] },
      ...(row
        ? stations.map((s, i): Prop => ({
            model: "multi_cleaner_bottle",
            at: [width / 2 - 0.2, 0.82, s.customer.at[1] + (i % 2 ? 0.3 : -0.3)],
          }))
        : []),
      ...plants(style.greenery, [
        { model: "potted_plant_01", at: [-3.7, 0, -0.9] },
        { model: "potted_plant_02", at: [0.9, 0, -6.7] },
        { model: "potted_plant_04", at: [-3.05, 1.05, -5.4] },
      ]),
    ],
    goods: [],
    lamps: row
      ? [
          [2.6, -1.7],
          [2.6, -3.2],
          [2.6, -4.7],
          [-2.3, -5.4],
          [-1.6, -2.6],
        ]
      : [
          [-2, -5.2],
          [0, -5.2],
          [2, -5.2],
          [-1.6, -2.6],
          [1.6, -2.6],
        ],
    prints: [
      { side: -1, z: -2.6, print: 2 },
      { side: -1, z: -3.6, print: 1 },
    ],
    board: { x: -2.3, y: 1.86, z: -depth + 0.06, w: 2.6, h: 1.0 },
  };
}

/** Point `distance` metres along a line of points, plus the direction of travel reversed (people face the front). */
export function along(line: Vec2[], distance: number): { at: Vec2; face: number } {
  let left = distance;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i]!;
    const [bx, bz] = line[i + 1]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (left <= len || i + 2 === line.length) {
      const k = Math.min(1, left / len);
      return { at: [ax + (bx - ax) * k, az + (bz - az) * k], face: Math.atan2(ax - bx, az - bz) };
    }
    left -= len;
  }
  return { at: line[0] ?? [0, 0], face: 0 };
}
