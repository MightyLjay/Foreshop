/**
 * A shop plan says where everything stands. It is plain data, so a plan can be built by code,
 * chosen by a person or suggested by a language model, and always be checked before drawing.
 * Units are metres. The shopfront is at z = 0, indoors is negative z, the street is positive z.
 */
export type Vec2 = [x: number, z: number];
export type Service = "counter" | "aisles" | "chairs";

export interface Spot { at: Vec2; face: number; sit?: boolean; via?: Vec2[]; seatHeight?: number }
export interface Station { customer: Spot; staff: Spot }
export interface Prop { model: string; at: [number, number, number]; turn?: number; scale?: number }
export interface CounterBox { x: number; z: number; w: number; d: number; h: number; glass?: boolean }
export interface Goods { product: number; model: string; scale: number; spots: [number, number, number, number?][] }

export interface ShopStyle {
  service: Service;
  floor: "herringbone_parquet" | "laminate_floor_02" | "floor_tiles_06";
  backWall: "long_white_tiles" | "beige_wall_001" | "whitewashed_brick" | "oak_veneer_01";
  wallTint: string;
  counter: "oak_veneer_01" | "natural_walnut_veneer" | "marble_01";
  greenery: number;
}

export interface ShopPlan {
  width: number; depth: number; height: number;
  doorX: number;
  style: ShopStyle;
  counters: CounterBox[];
  stations: Station[];
  queue: Vec2[];
  seats: Spot[];
  browse: Spot[];
  props: Prop[];
  goods: Goods[];
  lamps: Vec2[];
  board: { x: number; y: number; z: number; w: number; h: number };
}

export const STYLES: Record<string, ShopStyle> = {
  cafe: { service: "counter", floor: "herringbone_parquet", backWall: "long_white_tiles", wallTint: "#e4ddcf", counter: "natural_walnut_veneer", greenery: 3 },
  grocery: { service: "aisles", floor: "floor_tiles_06", backWall: "whitewashed_brick", wallTint: "#eef0ec", counter: "oak_veneer_01", greenery: 1 },
  salon: { service: "chairs", floor: "laminate_floor_02", backWall: "beige_wall_001", wallTint: "#e5d8d1", counter: "marble_01", greenery: 2 },
};

export const MAX_VISIBLE_STAFF = 6;
const FRONT = 0; // facing the street
const BACK = Math.PI; // facing the back wall
const LEFT = -Math.PI / 2;
const RIGHT = Math.PI / 2;

export function buildPlan(style: ShopStyle, staff: number, seats: number, stockedProducts: number[] = []): ShopPlan {
  const n = Math.max(1, Math.min(MAX_VISIBLE_STAFF, staff));
  if (style.service === "aisles") return aisles(style, n, stockedProducts);
  if (style.service === "chairs") return chairs(style, n);
  return counter(style, n, seats, stockedProducts);
}

const plants = (count: number, spots: Prop[]) => spots.slice(0, Math.max(0, Math.min(spots.length, count)));

function counter(style: ShopStyle, n: number, seatCount: number, stocked: number[]): ShopPlan {
  const width = 8.4, depth = 7.4;
  const cz = -5.15; // middle of the counter
  const left = -1.9;
  const right = 3.75;
  const gap = Math.min(1.25, 3.4 / Math.max(1, n - 1 || 1));
  const stations: Station[] = Array.from({ length: n }, (_, i) => ({
    customer: { at: [-1.25 + i * gap, cz + 0.78], face: BACK },
    staff: { at: [-1.25 + i * gap, cz - 0.75], face: FRONT },
  }));

  const sets: Vec2[] = [[0.35, -1.35], [1.95, -1.35], [3.5, -1.35], [1.15, -3.05], [2.85, -3.05]];
  const props: Prop[] = [];
  const seats: Spot[] = [];
  for (const [x, z] of sets) {
    if (seats.length >= seatCount) break;
    props.push({ model: "outdoor_table_chair_set_01", at: [x, 0, z] });
    seats.push(
      { at: [x, z + 0.62], face: BACK, sit: true, seatHeight: 0.46, via: [[x - 0.72, -3.95], [x - 0.72, z + 0.62]] },
      { at: [x, z - 0.6], face: FRONT, sit: true, seatHeight: 0.46, via: [[x - 0.72, -3.95], [x - 0.72, z - 0.6]] },
    );
  }

  const pastry = (x: number, y: number) => {
    const out: [number, number, number, number?][] = [];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) out.push([x - 0.33 + c * 0.22, y, cz + 0.12 - r * 0.17, (c * 7 + r * 3) % 5 * 0.12 - 0.2]);
    return out;
  };
  const shelves: [string, number, [number, number, number, number?][]][] = [
    ["hamburger_buns", 1, [[1.35, 1.0, cz + 0.12], [1.35, 1.0, cz - 0.08], [1.35, 1.22, cz + 0.12], [1.35, 1.22, cz - 0.08]]],
    ["croissant", 1, pastry(2.05, 1.0)],
    ["carrot_cake", 0.95, [[2.72, 1.0, cz + 0.03], [2.98, 1.0, cz + 0.03]]],
    ["strawberry_chocolate_cake", 0.95, [[2.72, 1.22, cz + 0.03], [2.98, 1.22, cz + 0.03], [3.3, 1.0, cz + 0.03]]],
  ];

  return {
    width, depth, height: 3.35, doorX: -3.0, style,
    counters: [
      { x: (left + 0.95) / 2, z: cz, w: 0.95 - left, d: 0.68, h: 1.06 },
      { x: (0.95 + right) / 2, z: cz, w: right - 0.95, d: 0.68, h: 0.94, glass: true },
      { x: 0.95, z: -depth + 0.34, w: 5.7, d: 0.6, h: 0.92 },
    ],
    stations,
    queue: [[-1.9, cz + 1.45], [-2.6, -3.1], [-3.0, -0.7], [-3.0, 0.75], [-1.9, 1.0], [4.0, 1.0]],
    seats, browse: [],
    props: [
      ...props,
      { model: "CashRegister_01", at: [-0.62, 1.06, cz], turn: BACK, scale: 0.62 },
      { model: "tea_set_01", at: [1.9, 0.92, -depth + 0.32], scale: 0.85 },
      { model: "vintage_electric_kettle", at: [2.75, 0.92, -depth + 0.32], turn: 0.5 },
      { model: "wicker_basket_01", at: [3.35, 0.92, -depth + 0.34] },
      { model: "wall_clock", at: [-3.1, 2.45, -depth + 0.03] },
      { model: "hanging_picture_frame_01", at: [width / 2 - 0.03, 1.75, -2.1], turn: LEFT },
      { model: "hanging_picture_frame_01", at: [width / 2 - 0.03, 1.75, -3.1], turn: LEFT },
      ...plants(style.greenery, [
        { model: "potted_plant_01", at: [-3.75, 0, -6.7] }, { model: "potted_plant_02", at: [3.75, 0, -4.15], scale: 0.9 },
        { model: "potted_plant_04", at: [-1.65, 1.06, cz - 0.05] }, { model: "potted_plant_02", at: [-3.7, 0, -5.2], scale: 0.8 },
      ]),
    ],
    goods: shelves.slice(0, stocked.length).map(([model, scale, spots], i) => ({ product: stocked[i] ?? 0, model, scale, spots })),
    lamps: [[-0.9, cz], [0.6, cz], [2.1, cz], [3.5, cz], [1.2, -2.2], [3.0, -2.2]],
    board: { x: 2.1, y: 1.98, z: -depth + 0.06, w: 3.1, h: 1.1 },
  };
}

function aisles(style: ShopStyle, n: number, stocked: number[]): ShopPlan {
  const width = 8.4, depth = 8.2;
  const stations: Station[] = Array.from({ length: n }, (_, i) => ({
    customer: { at: [-1.7, -1.75 - i * 1.05], face: LEFT },
    staff: { at: [-3.45, -1.75 - i * 1.05], face: RIGHT },
  }));
  const long = 0.75 + n * 1.05;
  const props: Prop[] = [
    { model: "CashRegister_01", at: [-2.6, 0.95, -1.75], turn: LEFT, scale: 0.6 },
    ...(n > 2 ? [{ model: "CashRegister_01", at: [-2.6, 0.95, -3.85] as [number, number, number], turn: LEFT, scale: 0.6 }] : []),
  ];
  // Wall and gondola shelving, filled with tins, bottles and cleaning goods.
  const shelf = (x: number, z: number, turn: number) => {
    props.push({ model: "steel_frame_shelves_01", at: [x, 0, z], turn, scale: 0.1 });
    const cos = Math.cos(turn), sin = Math.sin(turn);
    const goods = ["long_life_food", "wine_bottles_01", "multi_cleaner_bottle"];
    [0.42, 0.84, 1.26, 1.7].forEach((y, level) => {
      const kind = goods[(level + Math.round(Math.abs(x * 3 + z))) % goods.length] ?? "long_life_food";
      const items = kind === "multi_cleaner_bottle" ? [-0.4, -0.28, -0.16, -0.04, 0.08, 0.2, 0.32, 0.44] : kind === "wine_bottles_01" ? [-0.42, -0.36] : [-0.22, 0.28];
      for (const o of items) for (const dz of kind === "wine_bottles_01" ? [0.08] : [-0.08, 0.09]) {
        props.push({ model: kind, at: [x + o * cos + dz * sin, y, z - o * sin + dz * cos], turn });
      }
    });
  };
  for (let i = 0; i < 4; i++) shelf(-0.9 + i * 1.22, -depth + 0.36, 0);
  for (let i = 0; i < 3; i++) shelf(width / 2 - 0.34, -6.4 + i * 1.22, LEFT);
  for (let i = 0; i < 2; i++) { shelf(0.75, -5.6 + i * 1.22, LEFT); shelf(1.3, -5.6 + i * 1.22, RIGHT); }

  const fruit = ["food_apple_01", "lemon", "food_avocado_01", "yellow_onion", "sweet_potato", "bananas"];
  const crate = (i: number): Goods => {
    const x = 0.55 + (i % 3) * 0.95, z = -1.55 + Math.floor(i / 3) * -0.62;
    const model = fruit[i] ?? "lemon";
    const big = model === "bananas";
    const spots: [number, number, number, number?][] = [];
    for (let r = 0; r < (big ? 2 : 4); r++) for (let c = 0; c < (big ? 1 : 7); c++) spots.push([x - 0.33 + (big ? 0.33 : c * 0.11), 0.98 - Math.floor(i / 3) * -0.1 + (r % 2) * 0.012, z - 0.18 + r * (big ? 0.22 : 0.11), (c * 5 + r * 3) % 6]);
    return { product: stocked[1] ?? stocked[0] ?? 2, model, scale: 1, spots };
  };
  const bread: [number, number, number, number?][] = [];
  for (let i = 0; i < 8; i++) bread.push([-2.75 + (i % 2) * 0.42 - 0.2, 0.98 + Math.floor(i / 4) * 0.07, -long - 0.95 - (i % 4) * 0.15]);

  return {
    width, depth, height: 3.5, doorX: -3.0, style,
    counters: [
      { x: -2.6, z: -0.95 - long / 2, w: 0.72, d: long, h: 0.95 },
      { x: 1.5, z: -1.86, w: 2.95, d: 1.3, h: 0.92 },
      { x: -2.75, z: -long - 1.2, w: 1.1, d: 0.8, h: 0.92 },
    ],
    stations,
    queue: [[-1.1, -1.9], [-1.1, -4.9], [-0.2, -5.5], [-0.2, -2.9], [3.3, -2.9], [3.3, -4.6]],
    seats: [],
    browse: [
      { at: [0.5, -0.75], face: BACK }, { at: [1.5, -0.75], face: BACK }, { at: [2.4, -0.75], face: BACK }, { at: [0.9, -2.95], face: FRONT },
      { at: [2.2, -2.95], face: FRONT }, { at: [-0.6, -7.1], face: BACK }, { at: [0.8, -7.1], face: BACK }, { at: [2.1, -7.1], face: BACK },
      { at: [2.9, -6.0], face: RIGHT }, { at: [2.9, -4.4], face: RIGHT }, { at: [0.0, -4.9], face: RIGHT }, { at: [2.1, -5.2], face: LEFT }, { at: [-2.0, -long - 1.2], face: LEFT },
    ],
    props: [...props, ...plants(style.greenery, [{ model: "potted_plant_01", at: [3.75, 0, -0.65], scale: 0.9 }, { model: "potted_plant_02", at: [-3.7, 0, -7.6], scale: 0.9 }])],
    goods: [...fruit.map((_, i) => crate(i)), { product: stocked[0] ?? 0, model: "hamburger_buns", scale: 1, spots: bread }],
    lamps: [[-2.6, -1.7], [1.5, -1.8], [2.0, -4.6], [-0.4, -4.6], [0.6, -7.0], [2.9, -7.0]],
    board: { x: -2.75, y: 2.1, z: -depth + 0.06, w: 2.5, h: 1.1 },
  };
}

function chairs(style: ShopStyle, n: number): ShopPlan {
  const width = 8.4, depth = 7.4;
  const gap = Math.min(1.75, 5.6 / n);
  const props: Prop[] = [];
  const stations: Station[] = Array.from({ length: n }, (_, i) => {
    const z = -1.75 - i * Math.min(gap, 1.5);
    const row = n <= 4;
    const at: Vec2 = row ? [2.55, z] : [-2.2 + i * 1.15, -5.6];
    const face = row ? RIGHT : BACK;
    props.push({ model: "BarberShopChair_01", at: [at[0], 0, at[1]], turn: face });
    props.push(row
      ? { model: "ornate_mirror_01", at: [width / 2 - 0.04, 1.72, z], turn: LEFT, scale: 1.45 }
      : { model: "ornate_mirror_01", at: [at[0], 1.72, -depth + 0.04], scale: 1.35 });
    return {
      customer: { at, face, sit: true, seatHeight: 0.56, via: row ? [[1.5, z]] : [[at[0], -4.3]] },
      staff: { at: row ? [1.78, z + 0.28] : [at[0] + 0.28, -4.85], face: row ? RIGHT : BACK },
    };
  });
  const row = n <= 4;
  return {
    width, depth, height: 3.35, doorX: -3.0, style,
    counters: [
      { x: -2.3, z: -5.4, w: 1.9, d: 0.62, h: 1.05 },
      ...(row ? [{ x: width / 2 - 0.2, z: -1.75 - ((n - 1) * Math.min(gap, 1.5)) / 2, w: 0.36, d: Math.max(1.2, n * 1.42), h: 0.82 }] : []),
    ],
    stations,
    // Waiting customers use the sofas first, then stand.
    queue: [[-1.3, -2.1], [-1.3, -3.9], [0.2, -4.3], [0.2, -1.0], [-2.2, -0.8], [-3.0, 0.8], [3.5, 1.0]],
    seats: [], browse: [],
    props: [
      ...props,
      { model: "sofa_02", at: [-3.55, 0, -3.15], turn: RIGHT },
      { model: "modern_arm_chair_01", at: [-0.4, 0, -6.4], turn: 0.4 },
      { model: "CashRegister_01", at: [-2.7, 1.05, -5.4], scale: 0.55 },
      { model: "ceramic_vase_01", at: [-1.75, 1.05, -5.4] },
      { model: "hanging_picture_frame_01", at: [-width / 2 + 0.03, 1.8, -2.6], turn: RIGHT },
      { model: "hanging_picture_frame_01", at: [-width / 2 + 0.03, 1.8, -3.7], turn: RIGHT },
      { model: "wall_clock", at: [0.2, 2.4, -depth + 0.03] },
      ...(row ? stations.map((s, i): Prop => ({ model: "multi_cleaner_bottle", at: [width / 2 - 0.2, 0.82, s.customer.at[1] + (i % 2 ? 0.3 : -0.3)] })) : []),
      ...plants(style.greenery, [{ model: "potted_plant_01", at: [-3.7, 0, -0.9] }, { model: "potted_plant_02", at: [0.9, 0, -6.7] }, { model: "potted_plant_04", at: [-3.05, 1.05, -5.4] }]),
    ],
    goods: [],
    lamps: row ? [[2.6, -1.7], [2.6, -3.2], [2.6, -4.7], [-2.3, -5.4], [-1.6, -2.6]] : [[-2, -5.2], [0, -5.2], [2, -5.2], [-1.6, -2.6], [1.6, -2.6]],
    board: { x: -2.3, y: 2.05, z: -depth + 0.06, w: 2.6, h: 1.1 },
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
