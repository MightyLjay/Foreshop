import * as THREE from "three";
import { box, fuse, type Piece } from "./materials";

/** One material of a simple shape. Without its own colour it takes the colour of each copy. */
export interface Part {
  geometry: THREE.BufferGeometry;
  color?: string;
  roughness: number;
  metalness?: number;
  glass?: boolean;
}

const tube = (r: number, h: number, sides = 18, top = r) => new THREE.CylinderGeometry(top, r, h, sides);
const ball = (r: number) => new THREE.IcosahedronGeometry(r, 2);
const flat = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.scale(x, y, z);

function garment() {
  const s = new THREE.Shape();
  s.moveTo(-0.06, 0);
  s.quadraticCurveTo(0, -0.06, 0.06, 0);
  s.lineTo(0.2, -0.05);
  s.lineTo(0.28, -0.34);
  s.lineTo(0.19, -0.37);
  s.lineTo(0.165, -0.2);
  s.lineTo(0.175, -0.68);
  s.lineTo(-0.175, -0.68);
  s.lineTo(-0.165, -0.2);
  s.lineTo(-0.19, -0.37);
  s.lineTo(-0.28, -0.34);
  s.lineTo(-0.2, -0.05);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.03,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.014,
    bevelSegments: 2,
    curveSegments: 6,
  });
  return g.translate(0, 0, -0.015);
}

const WOOD = "#8a6444",
  STEEL = "#c9cdce";

const BUILD: Record<string, () => Part[]> = {
  "@book": () => [{ geometry: box(0.034, 0.23, 0.16, 0.004).translate(0, 0.115, 0), roughness: 0.65 }],
  "@bookflat": () => [
    {
      geometry: fuse([
        [box(0.16, 0.005, 0.23), 0, 0.0025, 0],
        [box(0.16, 0.005, 0.23), 0, 0.0325, 0],
        [box(0.005, 0.03, 0.23), -0.078, 0.0175, 0],
      ]),
      roughness: 0.6,
    },
    { geometry: box(0.15, 0.026, 0.218).translate(0.002, 0.0175, 0), color: "#efe8d8", roughness: 0.95 },
  ],
  "@cloth": () => [{ geometry: box(0.3, 0.036, 0.24, 0.014).translate(0, 0.018, 0), roughness: 0.95 }],
  "@garment": () => [
    { geometry: garment(), roughness: 0.95 },
    {
      geometry: fuse([
        [box(0.32, 0.012, 0.012), 0, -0.02, 0],
        [box(0.008, 0.06, 0.008), 0, 0.02, 0],
      ]),
      color: WOOD,
      roughness: 0.6,
    },
  ],
  "@box": () => [
    { geometry: box(0.3, 0.2, 0.22, 0.004).translate(0, 0.1, 0), roughness: 0.9 },
    { geometry: box(0.16, 0.09, 0.002).translate(0, 0.1, 0.111), color: "#f4efe2", roughness: 0.9 },
  ],
  "@tin": () => [
    { geometry: tube(0.075, 0.16).translate(0, 0.08, 0), roughness: 0.4 },
    {
      geometry: fuse([
        [tube(0.079, 0.012), 0, 0.162, 0],
        [tube(0.079, 0.012), 0, 0.006, 0],
      ]),
      color: STEEL,
      roughness: 0.3,
      metalness: 1,
    },
  ],
  "@tub": () => [
    { geometry: tube(0.105, 0.12, 24, 0.115).translate(0, 0.06, 0), color: STEEL, roughness: 0.3, metalness: 1 },
    {
      geometry: fuse([
        [flat(ball(0.108), 1, 0.5, 1), 0, 0.115, 0],
        [flat(ball(0.055), 1, 0.7, 1), 0.035, 0.155, 0.02],
        [flat(ball(0.05), 1, 0.7, 1), -0.04, 0.15, -0.025],
      ]),
      roughness: 0.7,
    },
  ],
  "@jar": () => [
    { geometry: tube(0.062, 0.15).translate(0, 0.085, 0), roughness: 0.85 },
    { geometry: tube(0.07, 0.2).translate(0, 0.1, 0), glass: true, roughness: 0.05 },
    { geometry: tube(0.072, 0.03).translate(0, 0.215, 0), color: WOOD, roughness: 0.6 },
  ],
  "@gift": () => [
    { geometry: box(0.2, 0.14, 0.2, 0.006).translate(0, 0.07, 0), roughness: 0.7 },
    {
      geometry: fuse([
        [box(0.204, 0.144, 0.022), 0, 0.071, 0],
        [box(0.022, 0.144, 0.204), 0, 0.071, 0],
        [flat(ball(0.034), 1.3, 0.8, 0.6), 0.03, 0.16, 0],
        [flat(ball(0.034), 1.3, 0.8, 0.6), -0.03, 0.16, 0],
      ]),
      color: "#f1e7d2",
      roughness: 0.5,
    },
  ],
  "@bouquet": () => {
    const ring = (n: number, r: number, y: number, s: number, o = 0): Piece[] =>
      Array.from({ length: n }, (_, i) => [
        flat(ball(s), 1, 0.8, 1),
        Math.cos((i / n) * 6.283 + o) * r,
        y + (i % 2) * 0.02,
        Math.sin((i / n) * 6.283 + o) * r,
      ]);
    return [
      { geometry: tube(0.085, 0.24, 20, 0.11).translate(0, 0.12, 0), color: "#9ba3a2", roughness: 0.4, metalness: 0.8 },
      {
        geometry: fuse([[tube(0.05, 0.2, 10, 0.15), 0, 0.33, 0], ...ring(7, 0.14, 0.4, 0.045, 0.4)]),
        color: "#4c6d3f",
        roughness: 0.9,
      },
      {
        geometry: fuse([...ring(8, 0.125, 0.46, 0.048), ...ring(5, 0.065, 0.51, 0.05, 0.5), [ball(0.05), 0, 0.535, 0]]),
        roughness: 0.8,
      },
    ];
  },
  // Furniture
  "@case": () => [
    {
      geometry: fuse([
        [box(0.03, 2, 0.3), -0.555, 1, 0],
        [box(0.03, 2, 0.3), 0.555, 1, 0],
        [box(1.08, 2, 0.015), 0, 1, -0.14],
        ...[0.06, 0.42, 0.78, 1.14, 1.5, 1.97].map((y): Piece => [box(1.08, 0.028, 0.29), 0, y, 0]),
      ]),
      color: WOOD,
      roughness: 0.7,
    },
  ],
  "@rail": () => [
    {
      geometry: fuse([
        [tube(0.014, 1.5), -0.56, 0.75, 0],
        [tube(0.014, 1.5), 0.56, 0.75, 0],
        [box(1.15, 0.024, 0.024), 0, 1.5, 0],
        [box(0.03, 0.025, 0.5), -0.56, 0.012, 0],
        [box(0.03, 0.025, 0.5), 0.56, 0.012, 0],
        [box(1.1, 0.02, 0.02), 0, 0.16, 0],
      ]),
      color: "#2a2d2e",
      roughness: 0.35,
      metalness: 0.9,
    },
  ],
  "@hood": () => [
    {
      geometry: fuse([
        [box(1.7, 0.12, 0.66, 0.01), 0, 1.98, 0.03],
        [
          tube(0.62, 0.34, 4, 0.2)
            .rotateY(Math.PI / 4)
            .scale(1.35, 1, 0.5) as THREE.BufferGeometry,
          0,
          2.2,
          0,
        ],
        [box(0.34, 0.95, 0.3), 0, 2.85, -0.1],
      ]),
      color: "#8b9293",
      roughness: 0.5,
      metalness: 0.85,
    },
    {
      geometry: fuse([
        [box(1.5, 0.03, 0.5), 0, 0.935, 0.02],
        ...[-0.5, -0.17, 0.17, 0.5].map((x): Piece => [tube(0.11, 0.03), x, 0.96, 0.04]),
      ]),
      color: "#1d1f21",
      roughness: 0.5,
    },
    {
      geometry: fuse([
        [tube(0.11, 0.12), -0.5, 1.03, 0.04],
        [tube(0.13, 0.05), 0.17, 1.0, 0.04],
      ]),
      color: "#7f8687",
      roughness: 0.3,
      metalness: 1,
    },
  ],
  "@taps": () => [
    {
      geometry: fuse([
        [tube(0.03, 0.3), -0.16, 0.15, 0],
        [tube(0.03, 0.3), 0.16, 0.15, 0],
        [box(0.5, 0.07, 0.08, 0.02), 0, 0.32, 0],
        ...[-0.16, 0, 0.16].map((x): Piece => [box(0.018, 0.02, 0.1), x, 0.3, 0.07]),
      ]),
      color: "#b99a5b",
      roughness: 0.25,
      metalness: 1,
    },
    {
      geometry: fuse([-0.16, 0, 0.16].map((x): Piece => [tube(0.014, 0.16, 12, 0.02), x, 0.43, 0.04])),
      color: "#20282a",
      roughness: 0.4,
    },
  ],
  "@stool": () =>
    [
      {
        geometry: fuse([
          [tube(0.03, 0.68), 0, 0.36, 0],
          [tube(0.2, 0.025, 24), 0, 0.012, 0],
          [new THREE.TorusGeometry(0.14, 0.012, 6, 20).rotateX(Math.PI / 2), 0, 0.3, 0],
        ]),
        color: "#2a2d2e",
        roughness: 0.4,
        metalness: 0.85,
      },
      { geometry: tube(0.18, 0.05, 24), color: WOOD, roughness: 0.6 },
    ].map((p, i) => (i ? { ...p, geometry: p.geometry.clone().translate(0, 0.72, 0) } : p)),
  "@ledge": () => [
    {
      geometry: fuse([
        [box(2.75, 0.045, 0.34, 0.006), 0, 1.02, 0],
        [box(0.04, 0.22, 0.03), -1.1, 0.9, -0.15],
        [box(0.04, 0.22, 0.03), 0, 0.9, -0.15],
        [box(0.04, 0.22, 0.03), 1.1, 0.9, -0.15],
      ]),
      color: WOOD,
      roughness: 0.6,
    },
  ],
  "@bench": () => [
    {
      geometry: fuse([
        [box(1.4, 0.05, 0.38, 0.008), 0, 0.45, 0],
        [box(1.4, 0.09, 0.03, 0.006), 0, 0.68, -0.18],
        [box(1.4, 0.09, 0.03, 0.006), 0, 0.84, -0.18],
      ]),
      color: WOOD,
      roughness: 0.65,
    },
    {
      geometry: fuse(
        [-0.6, 0.6].flatMap((x): Piece[] => [
          [box(0.05, 0.43, 0.34), x, 0.215, 0],
          [box(0.05, 0.42, 0.03), x, 0.66, -0.18],
        ]),
      ),
      color: "#2a2d2e",
      roughness: 0.4,
      metalness: 0.85,
    },
  ],
  "@shelf": () => [
    {
      geometry: fuse([
        [box(2.3, 0.035, 0.24, 0.004), 0, 0, 0],
        [box(0.02, 0.12, 0.2), -0.9, -0.07, -0.02],
        [box(0.02, 0.12, 0.2), 0.9, -0.07, -0.02],
      ]),
      color: WOOD,
      roughness: 0.65,
    },
  ],
};

const built = new Map<string, Part[]>();
export function simpleParts(model: string): Part[] {
  let p = built.get(model);
  if (!p) built.set(model, (p = BUILD[model]?.() ?? []));
  return p;
}
export const SIMPLE_MODELS = Object.keys(BUILD);
