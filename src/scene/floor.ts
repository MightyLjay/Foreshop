import { pick } from "./wares";
import type { ShopPlan, Prop } from "./plan";
import type { Body } from "./walk";

/**
 * Draws the street from above, like an architect's floor plan. It uses the same plans and the same
 * people as the 3D street, and needs nothing from the graphics card. All lengths are metres.
 */
type Pen = CanvasRenderingContext2D;

const INK = "#16201d",
  FLOOR = "#fdfcf8",
  GRAIN = "#efece1",
  WOOD = "#d9bd94",
  STONE = "#eeeae1",
  GLASS = "#a9cbd8",
  LEAF = "#7f9c78",
  LEAF_DARK = "#5f7f5c";

const box = (c: Pen, x: number, z: number, w: number, d: number, fill?: string, stroke?: string, line = 0.03) => {
  if (fill) {
    c.fillStyle = fill;
    c.fillRect(x - w / 2, z - d / 2, w, d);
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = line;
    c.strokeRect(x - w / 2, z - d / 2, w, d);
  }
};
const disc = (c: Pen, x: number, z: number, r: number, fill: string, stroke?: string, line = 0.025) => {
  c.beginPath();
  c.arc(x, z, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = line;
    c.stroke();
  }
};
const line = (c: Pen, points: [number, number][], stroke: string, width: number) => {
  c.beginPath();
  points.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.stroke();
};
/** Draws something at a place, turned the way the 3D model would be. */
const turned = (c: Pen, x: number, z: number, turn: number, draw: () => void) => {
  c.save();
  c.translate(x, z);
  c.rotate(-turn);
  draw();
  c.restore();
};

/** Pavement, road and the neighbours' walls, for the part of the street between two edges. */
export function drawGround(c: Pen, left: number, right: number, top: number, bottom: number) {
  const w = right - left;
  c.fillStyle = "#e1e5dc";
  c.fillRect(left, top, w, bottom - top);
  // Diagonal lines are how a plan shows what is solid.
  c.beginPath();
  for (let x = left + top - ((left + top) % 0.55); x < right - top; x += 0.55) {
    c.moveTo(x, 0);
    c.lineTo(x + top, top);
  }
  c.strokeStyle = "#d2d8cc";
  c.lineWidth = 0.035;
  c.stroke();
  c.fillStyle = "#eff0eb";
  c.fillRect(left, 0, w, 3.6);
  c.beginPath();
  for (let x = Math.ceil(left / 1.2) * 1.2; x < right; x += 1.2) {
    c.moveTo(x, 0.12);
    c.lineTo(x, 3.6);
  }
  for (const z of [1.2, 2.4]) {
    c.moveTo(left, z);
    c.lineTo(right, z);
  }
  c.strokeStyle = "#e1e4dc";
  c.lineWidth = 0.025;
  c.stroke();
  c.fillStyle = "#c6ccc5";
  c.fillRect(left, 3.6, w, 9.1);
  c.fillStyle = "#aab3a9";
  c.fillRect(left, 3.55, w, 0.14);
  c.fillStyle = "#eef0ec";
  for (let x = Math.floor(left / 6) * 6; x < right; x += 6) c.fillRect(x, 8.14, 2.2, 0.12);
  c.fillStyle = "#eff0eb";
  c.fillRect(left, 12.7, w, 2);
  c.fillStyle = "#cbd9c3";
  c.fillRect(left, 14.7, w, 60);
}

const SHELVES = new Set(["steel_frame_shelves_01", "@case", "@rail"]);

function drawProp(c: Pen, p: Prop) {
  const [x, , z] = p.at;
  if (p.model === "outdoor_table_chair_set_01") {
    for (const s of [0.62, -0.6]) box(c, x, z + s, 0.42, 0.42, WOOD, "#a98a5f");
    disc(c, x, z, 0.34, "#ead7b7", "#a98a5f");
  } else if (SHELVES.has(p.model))
    turned(c, x, z, p.turn ?? 0, () => {
      box(c, 0, 0, 1.14, 0.42, STONE, "#b9b3a3");
      line(
        c,
        [
          [-0.5, 0],
          [0.5, 0],
        ],
        "#cfc9b9",
        0.08,
      );
    });
  else if (p.model === "BarberShopChair_01")
    turned(c, x, z, p.turn ?? 0, () => {
      box(c, 0, 0, 0.62, 0.62, "#5d6360", "#3b413e");
      box(c, 0, -0.24, 0.62, 0.16, "#3b413e");
    });
  else if (p.model.startsWith("potted_plant") && p.at[1] < 0.2) plant(c, x, z, 0.3 * (p.scale ?? 1));
  else if (p.model === "@stool") disc(c, x, z, 0.19, "#cfa978", "#8a6444");
  else if (p.model === "@bench") box(c, x, z, 1.4, 0.4, WOOD, "#a98a5f");
  else if (p.model === "@ledge") turned(c, x, z, p.turn ?? 0, () => box(c, 0, 0, 2.75, 0.34, WOOD, "#a98a5f"));
  else if (p.model === "CashRegister_01") turned(c, x, z, p.turn ?? 0, () => box(c, 0, 0, 0.34, 0.3, "#3b413e"));
}

function plant(c: Pen, x: number, z: number, r: number) {
  for (let i = 0; i < 6; i++)
    disc(c, x + Math.cos(i * 1.047) * r * 0.62, z + Math.sin(i * 1.047) * r * 0.62, r * 0.55, i % 2 ? LEAF : LEAF_DARK);
  disc(c, x, z, r * 0.45, LEAF);
}

export interface ShopLook {
  paint: string;
  /** Null when the shop is shut that day. */
  open: boolean;
  /** Share of a product's stock that is left, by its place in the list. */
  left: (product: number) => number;
  delivers: boolean;
}

/** One open shop, with everything in it except the people. The middle of its front is at 0, 0. */
export function drawShop(c: Pen, plan: ShopPlan, look: ShopLook) {
  const { width: w, depth: d, doorX } = plan,
    l = -w / 2,
    r = w / 2,
    { paint } = look;
  c.fillStyle = FLOOR;
  c.fillRect(l, -d, w, d);
  c.save();
  c.beginPath();
  c.rect(l, -d, w, d);
  c.clip();
  c.beginPath();
  if (plan.style.floor === "floor_tiles_06") {
    for (let x = l; x < r; x += 0.6) {
      c.moveTo(x, -d);
      c.lineTo(x, 0);
    }
    for (let z = -d; z < 0; z += 0.6) {
      c.moveTo(l, z);
      c.lineTo(r, z);
    }
  } else
    for (let z = -d, k = 0; z < 0; z += 0.24, k++) {
      c.moveTo(l, z);
      c.lineTo(r, z);
      for (let x = l + (k % 3) * 0.6; x < r; x += 1.8) {
        c.moveTo(x, z);
        c.lineTo(x, z + 0.24);
      }
    }
  c.strokeStyle = GRAIN;
  c.lineWidth = 0.025;
  c.stroke();
  c.restore();

  for (const k of plan.counters) {
    box(c, k.x, k.z, k.w, k.d, k.glass ? "#dcebf0" : STONE, paint, 0.05);
    if (k.glass)
      line(
        c,
        [
          [k.x - k.w / 2 + 0.08, k.z + k.d / 2 - 0.1],
          [k.x + k.w / 2 - 0.08, k.z + k.d / 2 - 0.1],
        ],
        GLASS,
        0.05,
      );
  }
  for (const p of plan.props) drawProp(c, p);
  for (const g of plan.goods) {
    const shown = g.spots.slice(0, Math.ceil(look.left(g.product) * g.spots.length));
    for (const [x, , z] of shown)
      disc(c, x, z, 0.065, g.colors ? pick(g.colors, Math.round(x * 4 + z * 3)) : "#c58a4a");
  }

  // Walls, then the window with its posts, then the door.
  line(
    c,
    [
      [l + 0.1, 0.1],
      [l + 0.1, -d + 0.02],
      [r - 0.1, -d + 0.02],
      [r - 0.1, 0.1],
    ],
    paint,
    0.2,
  );
  line(
    c,
    [
      [l, 0],
      [doorX - 0.52, 0],
    ],
    paint,
    0.2,
  );
  const glass = doorX + 0.56;
  line(
    c,
    [
      [glass, 0],
      [r, 0],
    ],
    GLASS,
    0.09,
  );
  for (let i = 0; i <= 3; i++) box(c, glass + 0.04 + (i * (r - 0.1 - glass)) / 3, 0, 0.1, 0.18, paint);
  const hinge = doorX - 0.5;
  if (look.open) {
    line(
      c,
      [
        [hinge, 0],
        [hinge, 1],
      ],
      paint,
      0.07,
    );
    c.beginPath();
    c.arc(hinge, 0, 1, 0, Math.PI / 2);
    c.strokeStyle = paint;
    c.lineWidth = 0.02;
    c.setLineDash([0.08, 0.08]);
    c.stroke();
    c.setLineDash([]);
  } else
    line(
      c,
      [
        [hinge, 0],
        [hinge + 1, 0],
      ],
      paint,
      0.07,
    );

  turned(c, doorX - 1.02, 0.72, 0.22, () => box(c, 0, 0, 0.56, 0.4, "#2a322e", "#7a5638", 0.05));
  box(c, 3.6, 0.52, 1.0, 0.42, "#b79a72", "#8d7350");
  plant(c, 3.4, 0.52, 0.24);
  plant(c, 3.8, 0.52, 0.22);
  if (look.delivers) {
    for (const x of [0.98, 2.04]) box(c, x, 0.42, 0.66, 0.06, INK);
    line(
      c,
      [
        [0.98, 0.42],
        [2.04, 0.42],
      ],
      "#59605c",
      0.05,
    );
    line(
      c,
      [
        [1.8, 0.16],
        [1.8, 0.68],
      ],
      INK,
      0.05,
    );
    box(c, 0.94, 0.42, 0.46, 0.44, paint, "#ffffff", 0.03);
  }
}

/** The second shop before anything is tested: a closed shutter with a question on it. */
export function drawShut(c: Pen, plan: ShopPlan, paint: string, lines: string[]) {
  const { width: w, depth: d } = plan;
  c.fillStyle = "#e6eaf6";
  c.fillRect(-w / 2, -d, w, d);
  c.beginPath();
  for (let z = -d + 0.4; z < 0; z += 0.4) {
    c.moveTo(-w / 2, z);
    c.lineTo(w / 2, z);
  }
  c.strokeStyle = "#d5dbee";
  c.lineWidth = 0.04;
  c.stroke();
  c.strokeStyle = paint;
  c.lineWidth = 0.2;
  c.strokeRect(-w / 2 + 0.1, -d + 0.02, w - 0.2, d + 0.08);
  const size = Math.min(1.05, (w - 1.4) / (Math.max(...lines.map((x) => x.length)) * 0.56));
  // Text this small in metres would be rounded away, so it is drawn large and scaled down.
  c.save();
  c.translate(0, -d / 2 - ((lines.length - 1) * size * 1.12) / 2);
  c.scale(size / 100, size / 100);
  c.font = `760 100px "Archivo Variable", Archivo, sans-serif`;
  c.fillStyle = paint;
  c.textAlign = "center";
  c.textBaseline = "middle";
  lines.forEach((t, i) => c.fillText(t, 0, i * 112));
  c.restore();
}

/** People from above: shoulders in the colour of what they wear, and a head that shows which way they look. */
export function drawPeople(c: Pen, bodies: Body[], uniform: string, chosen: Body | undefined) {
  if (chosen) disc(c, chosen.x, chosen.z, 0.46, "rgb(240 167 34 / .25)", "#f0a722", 0.07);
  for (const b of bodies) {
    const { look } = b,
      staff = b.actor === null;
    c.save();
    c.translate(b.x, b.z);
    c.rotate(-b.yaw);
    c.scale(look.scale, look.scale);
    const stride = Math.sin(b.stride) * Math.min(0.16, b.speed * 0.12);
    // Somebody at a table has their feet under it.
    if (b.sit < 0.5)
      for (const s of [-1, 1]) {
        c.beginPath();
        c.ellipse(s * 0.085, 0.05 + s * stride, 0.06, 0.13, 0, 0, Math.PI * 2);
        c.fillStyle = look.shoes;
        c.fill();
      }
    c.beginPath();
    c.ellipse(0, 0, 0.25 * look.broad, 0.14, 0, 0, Math.PI * 2);
    c.fillStyle = staff ? uniform : (look.jacket ?? look.top);
    c.fill();
    c.strokeStyle = "rgb(22 32 29 / .55)";
    c.lineWidth = 0.02;
    c.stroke();
    disc(c, 0, 0.035, 0.105, look.skin);
    disc(c, 0, -0.012, 0.108, look.hair);
    c.restore();
  }
}
