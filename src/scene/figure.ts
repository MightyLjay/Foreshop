import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Figures are drawn like the people in an architect's model: accurate proportions, real clothes
 * and hair shapes, no faces. Every limb pivots at its joint, so poses are only angles.
 */
const v2 = (x: number, y: number) => new THREE.Vector2(x, y);

/** Smooth body of revolution, flattened front to back. */
function lathe(points: [radius: number, y: number][], depth = 1, segments = 14, rows = points.length * 2): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => v2(Math.max(r, 0.0005), y)));
  const g = new THREE.LatheGeometry(curve.getPoints(rows), segments);
  g.scale(1, 1, depth);
  g.computeVertexNormals();
  return g;
}

/** Tapered limb with rounded ends centred on the joints, so neighbouring limbs always meet. */
const limb = (top: number, middle: number, bottom: number, length: number) => {
  const points: THREE.Vector2[] = [];
  for (let i = 4; i >= 1; i--) points.push(v2(Math.max(0.0004, top * Math.cos((i / 4) * (Math.PI / 2))), top * Math.sin((i / 4) * (Math.PI / 2))));
  for (let i = 0; i <= 5; i++) {
    const k = i / 5;
    points.push(v2(k < 0.5 ? top + (middle - top) * k * 2 : middle + (bottom - middle) * (k - 0.5) * 2, -length * k));
  }
  for (let i = 1; i <= 4; i++) points.push(v2(Math.max(0.0004, bottom * Math.cos((i / 4) * (Math.PI / 2))), -length - bottom * Math.sin((i / 4) * (Math.PI / 2))));
  const g = new THREE.LatheGeometry(points.reverse(), 10);
  g.computeVertexNormals();
  return g;
};

const clean = (g: THREE.BufferGeometry) => {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!["position", "normal"].includes(name)) out.deleteAttribute(name);
  return out;
};
const merge = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map(clean))!;

export const HEIGHT = 1.72;
export const J = { hip: 0.91, knee: 0.43, shoulder: 1.415, elbow: 0.285, neck: 1.47, hipX: 0.088, shoulderX: 0.188 } as const;

function headGeometry() {
  const skull = new THREE.SphereGeometry(0.1, 16, 12);
  skull.scale(0.8, 1.14, 0.94);
  const p = skull.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    // Narrow the jaw and push it slightly forward.
    const y = p.getY(i);
    if (y < 0) {
      const k = 1 + y * 2.6;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * (1 + y * 1.5) + -y * 0.16);
    }
  }
  skull.computeVertexNormals();
  skull.translate(0, 0.15, 0.012);
  const neck = lathe([[0.056, -0.05], [0.046, 0.02], [0.047, 0.09]], 1, 14);
  const nose = new THREE.SphereGeometry(0.014, 5, 4);
  nose.scale(0.8, 1.5, 1);
  nose.translate(0, 0.142, 0.108);
  const ears = [-1, 1].map((s) => {
    const e = new THREE.SphereGeometry(0.02, 6, 5);
    e.scale(0.45, 1.1, 0.7);
    e.translate(s * 0.08, 0.145, 0);
    return e;
  });
  return merge(skull, neck, nose, ...ears);
}

function hair(style: "short" | "bob" | "bun") {
  const cap = new THREE.SphereGeometry(0.108, 16, 8, 0, Math.PI * 2, 0, style === "bob" ? Math.PI * 0.62 : Math.PI * 0.52);
  cap.scale(0.84, 1.14, 0.99);
  cap.rotateX(-0.42);
  cap.translate(0, 0.162, 0.002);
  if (style === "short") return merge(cap);
  if (style === "bun") {
    const bun = new THREE.SphereGeometry(0.042, 10, 7);
    bun.translate(0, 0.235, -0.085);
    return merge(cap, bun);
  }
  const back = lathe([[0.001, 0.12], [0.08, 0.1], [0.094, 0.02], [0.088, -0.07], [0.06, -0.095], [0.001, -0.1]], 0.62, 14);
  back.translate(0, 0.1, -0.045);
  return merge(cap, back);
}

function shoe() {
  const g = new THREE.SphereGeometry(0.05, 10, 6);
  g.scale(0.88, 0.8, 2.35);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.018) p.setY(i, -0.018);
  g.translate(0, -0.038, 0.048);
  return merge(g);
}

export function figureParts() {
  const torso = lathe([[0.001, -0.07], [0.152, -0.05], [0.168, 0.04], [0.142, 0.2], [0.168, 0.36], [0.186, 0.45], [0.165, 0.515], [0.07, 0.56], [0.052, 0.59]], 0.64, 18);
  const apron = lathe([[0.176, -0.3], [0.178, -0.1], [0.176, 0.05], [0.152, 0.2], [0.16, 0.33]], 0.7, 18);
  return {
    torso,
    skirt: lathe([[0.15, 0.06], [0.172, -0.04], [0.196, -0.24], [0.218, -0.44]], 0.74, 18),
    apron,
    head: headGeometry(),
    hairShort: hair("short"),
    hairBob: hair("bob"),
    hairBun: hair("bun"),
    upperArm: limb(0.053, 0.047, 0.041, J.elbow),
    foreArm: limb(0.041, 0.036, 0.029, 0.235),
    hand: (() => { const g = new THREE.SphereGeometry(0.034, 7, 6); g.scale(0.72, 1.35, 0.95); g.translate(0, -0.03, 0.004); return merge(g); })(),
    thigh: limb(0.086, 0.073, 0.058, J.hip - J.knee - 0.02),
    shin: limb(0.058, 0.053, 0.04, J.knee - 0.075),
    shoe: shoe(),
    bag: (() => { const g = new THREE.BoxGeometry(0.22, 0.26, 0.09); g.translate(0, -0.2, 0); return merge(g); })(),
  };
}
export type PartName = keyof ReturnType<typeof figureParts>;

export interface Look {
  scale: number; skin: string; hair: string; hairStyle: 0 | 1 | 2; top: string; legs: string; shoes: string;
  skirt: boolean; sleeves: boolean; bag: boolean; broad: number;
}

const SKIN = ["#f0cdb3", "#e2b08e", "#c98e67", "#a86d47", "#7c4c30", "#573321"];
const HAIR = ["#1d1512", "#2d1f17", "#4a3020", "#75502f", "#a9875a", "#8d8781", "#5b2a1a"];
const TOPS = ["#c8ccc9", "#3c4a5a", "#7d3f3a", "#d9c7a0", "#4f6152", "#9aa7b4", "#2c2c30", "#b9714a", "#e8e5de", "#6a5570", "#89a0a0", "#c49a3a"];
const LEGS = ["#2b3038", "#3d4b5e", "#5a5348", "#22242a", "#8a7d68", "#4a5568"];
const SHOES = ["#1f1b19", "#4b3325", "#d8d6d1", "#2e3238"];
const pick = <T,>(list: T[], n: number) => list[n % list.length] as T;

export function lookFor(seed: number): Look {
  const b = (i: number) => (seed >>> (i * 4)) & 15;
  const style = (b(2) % 3) as 0 | 1 | 2;
  return {
    scale: 0.93 + (b(0) / 15) * 0.13, skin: pick(SKIN, b(1)), hair: pick(HAIR, b(3)), hairStyle: style,
    top: pick(TOPS, b(4) + b(1)), legs: pick(LEGS, b(5)), shoes: pick(SHOES, b(6)),
    skirt: style !== 0 && b(7) % 4 === 0, sleeves: b(5) % 3 !== 0, bag: b(6) % 3 === 0, broad: style === 0 ? 1.06 : 0.95,
  };
}
