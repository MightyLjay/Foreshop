import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Figures in the style of a fine architect's model: accurate proportions, simple faces, real
 * hairlines and clothes. Every limb pivots at its joint, so poses are only angles.
 * Each vertex carries a colour that multiplies the person's own, which is how eyes and lips stay on one mesh.
 */
const v2 = (x: number, y: number) => new THREE.Vector2(x, y);
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
type Tint = (x: number, y: number, z: number) => [number, number, number];

/** Drops what is not needed and gives every vertex a colour, white unless told otherwise. */
function clean(g: THREE.BufferGeometry, tint?: Tint): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!["position", "normal", "color"].includes(name)) out.deleteAttribute(name);
  if (!out.attributes.color || tint) {
    const p = out.attributes.position!;
    const c = new Float32Array(p.count * 3).fill(1);
    if (tint) for (let i = 0; i < p.count; i++) c.set(tint(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
    out.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  return out;
}
const merge = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => clean(g)))!;

interface LatheOptions { depth?: number; segments?: number; rows?: number; from?: number; sweep?: number; fold?: (angle: number, y: number) => number }
/** Smooth body of revolution, flattened front to back. Angle 0 is the front. */
function lathe(points: [radius: number, y: number][], { depth = 1, segments = 16, rows = points.length * 2, from = 0, sweep = Math.PI * 2, fold }: LatheOptions = {}): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => v2(Math.max(r, 0.0005), y)));
  const g = new THREE.LatheGeometry(curve.getPoints(rows), segments, from, sweep);
  if (fold) {
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      if (r < 0.01) continue;
      const k = 1 + fold(Math.atan2(x, z), p.getY(i)) / r;
      p.setXYZ(i, x * k, p.getY(i), z * k);
    }
  }
  g.scale(1, 1, depth);
  g.computeVertexNormals();
  return closeSeam(g, sweep);
}
/** A full turn repeats its first column, and the two copies need the same normal or a line shows. */
function closeSeam(g: THREE.BufferGeometry, sweep: number) {
  if (sweep < Math.PI * 2 - 0.001) return g;
  const p = g.attributes.position!, n = g.attributes.normal!;
  const seen = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
    seen.set(key, [...(seen.get(key) ?? []), i]);
  }
  const v = new THREE.Vector3();
  for (const same of seen.values()) if (same.length > 1) {
    v.set(0, 0, 0);
    for (const i of same) v.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)));
    v.normalize();
    for (const i of same) n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Tapered limb with rounded ends centred on the joints, so neighbouring limbs always meet. */
function limb(top: number, middle: number, bottom: number, length: number, flare = 0): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [];
  for (let i = 4; i >= 1; i--) points.push(v2(Math.max(0.0004, top * Math.cos((i / 4) * (Math.PI / 2))), top * Math.sin((i / 4) * (Math.PI / 2))));
  for (let i = 0; i <= 6; i++) {
    const k = i / 6;
    points.push(v2((k < 0.5 ? top + (middle - top) * k * 2 : middle + (bottom - middle) * (k - 0.5) * 2) + (i === 6 ? flare : 0), -length * k));
  }
  for (let i = 1; i <= 4; i++) points.push(v2(Math.max(0.0004, bottom * Math.cos((i / 4) * (Math.PI / 2))), -length - bottom * Math.sin((i / 4) * (Math.PI / 2))));
  const g = new THREE.LatheGeometry(points.reverse(), 12);
  g.computeVertexNormals();
  return closeSeam(g, Math.PI * 2);
}

export const HEIGHT = 1.72;
export const J = { hip: 0.91, knee: 0.43, shoulder: 1.37, elbow: 0.275, neck: 1.47, hipX: 0.085, shoulderX: 0.166 } as const;

/* Head. The same formula shapes the skull and everything that sits on it. */

const C = { y: 0.152, z: 0.012, rx: 0.077, ry: 0.115, rz: 0.095 };
/** Point on the skull at an angle around the head (0 is the face) and an angle down from the crown. */
function skull(az: number, down: number, out = 0): [number, number, number] {
  const ky = Math.cos(down), ring = Math.sin(down);
  let x = C.rx * ring * Math.sin(az), z = C.rz * ring * Math.cos(az);
  if (ky < 0) {
    // Jaw: narrower towards the chin, and forward of the neck.
    const low = -ky;
    x *= (1 - low * 0.36) * Math.max(ring, 0.001) ** -0.32;
    z = z * (1 - low * 0.14) + low * 0.016;
  } else x *= 1 + Math.sin(down) * ky * 0.06;
  const n = new THREE.Vector3(x / (C.rx * C.rx), (ky * C.ry) / (C.ry * C.ry), z / (C.rz * C.rz)).normalize();
  return [x + n.x * out, C.y + ky * C.ry + n.y * out, C.z + z + n.z * out];
}

const bump = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));
const EYE = { x: 0.0305, y: 0.158 };

function headGeometry() {
  const cols = 34, rows = 26;
  const pos: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    // Columns crowd towards the face, where the detail is.
    const u = (i / cols) * 2 - 1;
    const az = Math.PI * Math.sign(u) * (0.45 * Math.abs(u) + 0.55 * Math.abs(u) ** 2.2);
    const [x, y, z0] = skull(az, (j / rows) * Math.PI);
    let z = z0;
    if (z0 > C.z) {
      const s = Math.abs(x);
      z -= 0.011 * bump(s, y, EYE.x, EYE.y + 0.001, 0.017, 0.012);
      z += 0.005 * bump(s, y, 0.026, 0.179, 0.026, 0.009);
      z += 0.003 * bump(s, y, 0.04, 0.13, 0.016, 0.018);
      z += 0.0055 * bump(s, y, 0, 0.104, 0.019, 0.006) - 0.0035 * bump(s, y, 0, 0.1005, 0.019, 0.0022);
      z += 0.005 * bump(s, y, 0, 0.066, 0.018, 0.014);
    }
    pos.push(x, y, z);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  closeSeam(g, Math.PI * 2);
  const face = clean(g, (x, y, z) => {
    if (z < C.z + 0.02) return [1, 1, 1];
    const lips = bump(x, y, 0, 0.1035, 0.021, 0.0068) * 0.95, cheek = bump(Math.abs(x), y, 0.043, 0.128, 0.018, 0.016) * 0.35;
    const line = bump(x, y, 0, 0.1008, 0.02, 0.0018) * 0.45;
    return [1 - lips * 0.12 - line, 1 - lips * 0.4 - cheek * 0.18 - line, 1 - lips * 0.36 - cheek * 0.16 - line];
  });

  const neck = lathe([[0.062, -0.075], [0.052, -0.02], [0.047, 0.03], [0.05, 0.1]], { segments: 16 });
  // Nose: a narrow bridge running down to a rounded tip.
  const nose = new THREE.SphereGeometry(1, 10, 10);
  {
    const p = nose.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const k = (p.getY(i) + 1) / 2, wide = 0.0062 + (1 - smooth(0, 0.55, k)) * 0.0062;
      const out = 0.004 + (1 - smooth(0.1, 1, k)) * 0.0185;
      p.setXYZ(i, p.getX(i) * wide, 0.126 + k * 0.042, 0.0975 + p.getZ(i) * out * (k < 0.08 ? 0.6 : 1));
    }
    nose.computeVertexNormals();
  }
  const ears = [-1, 1].map((s) => {
    const e = new THREE.SphereGeometry(0.022, 8, 7);
    e.scale(0.32, 1.22, 0.72);
    e.rotateY(s * 0.35);
    e.translate(s * 0.079, 0.15, 0.004);
    return clean(e, () => [1, 0.94, 0.92]);
  });
  return merge(face, neck, nose, ...ears);
}

/** Eyes are the only part with their own colours, so they are a separate small mesh. */
function eyes() {
  return merge(...[-1, 1].flatMap((s) => {
    const at = (r: number, sx: number, sy: number, dz: number, c: [number, number, number], dx = 0, dy = 0) => {
      const g = new THREE.SphereGeometry(r, 10, 8);
      g.scale(sx, sy, 0.6);
      g.rotateY(s * 0.3);
      g.translate(s * EYE.x + dx, EYE.y + dy, 0.0885 + dz);
      return clean(g, () => c);
    };
    return [at(0.0108, 1, 0.62, 0, [0.82, 0.8, 0.77]), at(0.0066, 1, 0.94, 0.0033, [0.05, 0.035, 0.028]), at(0.0122, 1.02, 0.2, 0.0012, [0.07, 0.05, 0.04], 0, 0.0056), at(0.0016, 1, 1, 0.0071, [1, 1, 1], 0.0018, 0.0022)];
  }));
}

/* Hair */

interface HairStyle {
  /** Height of the hair's edge at angles around the head, from the face to the back. */
  edge: [angle: number, y: number][];
  thick: number;
  /** Extra height on top. */
  crown?: number;
  /** How far hair falls straight instead of following the skull. */
  hang?: boolean;
  /** Angle of the parting. */
  part?: number;
  curl?: number;
  strands?: number;
}
const along = (points: [number, number][], x: number) => {
  for (let i = 1; i < points.length; i++) {
    const [a, y0] = points[i - 1]!, [b, y1] = points[i]!;
    if (x <= b) return y0 + (y1 - y0) * smooth(a, b, x);
  }
  return points.at(-1)![1];
};

/** A sheet of hair from the crown to a hairline, tucked into the skin at its edge. */
function hair({ edge, thick, crown = 0, hang = false, part, curl = 0, strands = 1 }: HairStyle): THREE.BufferGeometry {
  const cols = 60, rows = 16;
  const pos: number[] = [], index: number[] = [], shade: number[] = [];
  const shift = part ?? 0;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const az = (i / cols) * Math.PI * 2 - Math.PI;
    const side = Math.abs(az);
    const bottom = along(edge, side);
    const v = j / rows;
    const top = C.y + C.ry;
    const equator = C.y - 0.012;
    const strand = Math.sin(az * 19 + v * 2.2) * 0.5 + Math.sin(az * 37 + v * 4) * 0.5;
    const lump = curl ? Math.sin(az * 9 + v * 13) * Math.sin(az * 5 - v * 17) + Math.sin(az * 15 + v * 8) * 0.5 : 0;
    const parting = part === undefined ? 0 : Math.exp(-(((az - shift) / 0.12) ** 2)) * smooth(0.02, 0.2, v) * (1 - smooth(0.75, 1, v));
    const tuck = smooth(1, 0.86, v);
    let out = thick * (0.75 + 0.25 * Math.sin(Math.min(1, v * 1.2) * Math.PI)) + crown * (1 - smooth(0, 0.5, v)) * (0.6 + 0.4 * Math.cos(az));
    out += strand * 0.0016 * strands + lump * curl - parting * 0.006;
    const y0 = top + (bottom - top) * v;
    let p: [number, number, number];
    if (hang && bottom < equator) {
      // Follow the skull to its widest point, then fall straight to the ends.
      const split = 0.45;
      if (v <= split) p = skull(az, (v / split) * (Math.PI * 0.53), out);
      else {
        const k = (v - split) / (1 - split);
        const [x, , z] = skull(az, Math.PI * 0.53, out);
        const inward = 1 - smooth(0.72, 1, k) * 0.16 + k * 0.05;
        p = [x * inward, equator + (bottom - equator) * k, (z - C.z) * inward + C.z - k * 0.006];
      }
    } else p = skull(az, Math.acos(clamp((y0 - C.y) / C.ry, -0.98, 1)), out * tuck - (1 - tuck) * 0.008);
    pos.push(...p);
    const dark = 0.86 + strand * 0.09 * strands - parting * 0.35 + lump * (curl ? 0.12 : 0);
    shade.push(dark, dark, dark);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return closeSeam(g, Math.PI * 2);
}
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 14, 10); g.scale(sx, sy, sz); g.translate(x, y, z); return clean(g, (px, py) => { const s = 0.86 + Math.sin(Math.atan2(py - y, px - x) * 9) * 0.1; return [s, s, s]; }); };
/** Eyebrows share the hair's colour, so every style carries its own. */
const brows = (wide = 1) => [-1, 1].map((s) => {
  const g = new THREE.SphereGeometry(0.0135, 8, 5);
  g.scale(1.08, 0.2 * wide, 0.3);
  g.rotateZ(-s * 0.13);
  g.rotateY(s * 0.32);
  g.translate(s * 0.0315, 0.1765, 0.0945);
  return g;
});

const SHORT: HairStyle["edge"] = [[0, 0.215], [0.6, 0.213], [0.95, 0.196], [1.28, 0.146], [1.45, 0.142], [1.6, 0.176], [1.85, 0.172], [2.2, 0.1], [Math.PI, 0.066]];
const FALL = (end: number): HairStyle["edge"] => [[0, 0.214], [0.5, 0.208], [0.86, 0.176], [1.04, end], [Math.PI, end]];

/** Headscarf: close around the face and draped over the neck and shoulders. */
function scarf() {
  const cloth = hair({ edge: [[0, 0.213], [0.45, 0.205], [0.8, 0.165], [0.98, 0.06], [Math.PI, 0]], thick: 0.013, hang: true, strands: 0.35 });
  const drape = lathe([[0.066, 0.075], [0.082, 0.04], [0.12, 0], [0.17, -0.03], [0.199, -0.062], [0.206, -0.088]], { depth: 0.8, segments: 26, fold: (a, y) => Math.sin(a * 6 + y * 40) * 0.004 });
  return merge(cloth, drape, ...brows().map((g) => clean(g, () => [0.16, 0.12, 0.1])));
}

/* Clothes and hands */

function hand() {
  const palm = new THREE.SphereGeometry(0.034, 9, 7);
  palm.scale(0.42, 1.12, 0.98);
  palm.translate(0, -0.036, 0.002);
  const finger = (z: number, length: number, r: number, bend: number) => {
    const g = new THREE.CapsuleGeometry(r, length, 2, 6);
    g.translate(0, -length / 2, 0);
    g.rotateZ(bend);
    g.translate(0, -0.063, z);
    return g;
  };
  const thumb = new THREE.CapsuleGeometry(0.0088, 0.034, 2, 6);
  thumb.rotateX(-0.75);
  thumb.translate(0, -0.044, 0.036);
  return merge(palm, finger(0.021, 0.046, 0.0078, 0.06), finger(0.0075, 0.052, 0.0082, 0.1), finger(-0.006, 0.048, 0.0078, 0.14), finger(-0.0185, 0.036, 0.0068, 0.18), thumb);
}

function shoe() {
  const g = new THREE.SphereGeometry(0.05, 14, 9);
  g.scale(0.88, 0.86, 2.35);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < -0.02) p.setY(i, -0.02);
    // Toes are lower than the ankle.
    if (p.getZ(i) > 0.02 && p.getY(i) > 0) p.setY(i, p.getY(i) * (1 - smooth(0.02, 0.11, p.getZ(i)) * 0.45));
  }
  g.computeVertexNormals();
  g.translate(0, -0.038, 0.048);
  const sole = new THREE.CylinderGeometry(0.048, 0.047, 0.012, 16);
  sole.scale(0.92, 1, 2.42);
  sole.translate(0, -0.06, 0.048);
  return merge(g, clean(sole, () => [0.55, 0.53, 0.5]));
}

const TORSO: [number, number][] = [[0.001, -0.075], [0.15, -0.055], [0.166, 0.02], [0.152, 0.13], [0.15, 0.2], [0.168, 0.32], [0.184, 0.405], [0.187, 0.455], [0.176, 0.496], [0.145, 0.526], [0.1, 0.55], [0.07, 0.567], [0.054, 0.585]];
const DEPTH = 0.64;
const folds = (a: number, y: number) => Math.sin(a * 4 + y * 22) * 0.0028 * (1 - smooth(0.12, 0.34, y)) + Math.sin(a * 7 - y * 30) * 0.0012;

/** Shirt with a visible neckline. */
function torso() {
  const body = lathe(TORSO, { depth: DEPTH, segments: 24, rows: 26, fold: folds });
  const collar = lathe([[0.063, 0.548], [0.0625, 0.565], [0.058, 0.585]], { depth: 0.86, segments: 18, rows: 4 });
  return merge(clean(body, (_x, y) => { const s = 1 - smooth(-0.03, -0.07, y) * 0.35; return [s, s, s]; }), clean(collar, () => [0.82, 0.82, 0.82]));
}
/** Open jacket worn over the shirt: a shell with a gap down the front and turned-back lapels. */
function jacket() {
  const gap = (y: number) => 0.2 + smooth(0.2, 0.5, y) * 0.36;
  const g = lathe(TORSO.slice(1, -1).map(([r, y]) => [r + 0.013 + smooth(0.4, 0.5, y) * 0.011, y + smooth(0.4, 0.5, y) * 0.004]), { depth: DEPTH + 0.035, segments: 34, rows: 22, from: 0.001, sweep: Math.PI * 2 - 0.002, fold: (a, y) => folds(a, y) + 0.001 });
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    // Squeeze the whole turn into what the opening leaves free.
    const x = p.getX(i), z = p.getZ(i) / (DEPTH + 0.035), r = Math.hypot(x, z), y = p.getY(i);
    const a = (Math.atan2(x, z) + Math.PI * 2) % (Math.PI * 2);
    const open = gap(y), b = open + (a / (Math.PI * 2)) * (Math.PI * 2 - open * 2);
    const turned = Math.exp(-(((Math.min(b, Math.PI * 2 - b) - open) / 0.1) ** 2)) * 0.007;
    p.setXYZ(i, Math.sin(b) * (r + turned), y, Math.cos(b) * (r + turned) * (DEPTH + 0.035));
  }
  g.computeVertexNormals();
  const collar = lathe([[0.076, 0.535], [0.079, 0.562], [0.07, 0.594]], { depth: 0.86, segments: 20, rows: 4, from: 0.6, sweep: Math.PI * 2 - 1.2 });
  return merge(clean(g, (x, y, z) => { const a = Math.abs(Math.atan2(x, z)); const s = y > 0.2 && a < gap(y) + 0.17 ? 0.8 : 1; return [s, s, s]; }), clean(collar, () => [0.86, 0.86, 0.86]));
}
/** Bib apron: a front panel, straps and a skirt that wraps most of the way round. */
function apron() {
  const skirt = lathe([[0.2, -0.36], [0.192, -0.15], [0.18, 0.02], [0.165, 0.12]], { depth: 0.74, segments: 22, from: -2.2, sweep: 4.4, fold: (a, y) => Math.sin(a * 5) * 0.004 * (1 - smooth(-0.2, 0.1, y)) });
  const bib = lathe([[0.166, 0.115], [0.165, 0.2], [0.178, 0.32], [0.192, 0.4]], { depth: 0.69, segments: 12, from: -0.72, sweep: 1.44 });
  const band = lathe([[0.168, 0.095], [0.168, 0.13]], { depth: 0.73, segments: 24, rows: 2 });
  const straps = [-1, 1].map((s) => {
    const path = new THREE.CatmullRomCurve3([[0.105, 0.395, 0.112], [0.098, 0.5, 0.085], [0.085, 0.556, 0.015], [0.09, 0.5, -0.09], [0.06, 0.3, -0.122], [0.03, 0.12, -0.124]].map(([x, y, z]) => new THREE.Vector3(x! * s, y, z)));
    const g = new THREE.TubeGeometry(path, 16, 0.0095, 5);
    return g;
  });
  return merge(skirt, bib, clean(band, () => [0.8, 0.8, 0.8]), ...straps);
}

/** Folded paper bag, carried home by people who bought something. */
function parcel() {
  const g = new THREE.BoxGeometry(0.17, 0.2, 0.095, 1, 1, 1);
  g.translate(0, -0.2, 0.01);
  const handles = [-0.03, 0.05].map((z) => { const h = new THREE.TorusGeometry(0.036, 0.003, 5, 12, Math.PI); h.translate(0, -0.1, z); return h; });
  const label = new THREE.BoxGeometry(0.075, 0.075, 0.098);
  label.translate(0, -0.2, 0.01);
  return merge(g, ...handles, clean(label, () => [1.25, 1.35, 1.5]));
}
function phone() {
  const body = new THREE.BoxGeometry(0.07, 0.145, 0.008);
  const screen = new THREE.PlaneGeometry(0.062, 0.134);
  screen.translate(0, 0, 0.0045);
  return merge(clean(body, () => [0.06, 0.065, 0.07]), clean(screen, (_x, y) => (Math.sin(y * 170) > 0.2 ? [0.75, 0.85, 0.95] : [0.35, 0.45, 0.6])));
}
function handbag() {
  const g = new THREE.BoxGeometry(0.24, 0.2, 0.085, 4, 3, 2);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 - (p.getY(i) + 0.1) * 0.7), p.getY(i), p.getZ(i) * (1 - Math.abs(p.getY(i)) * 1.5));
  g.computeVertexNormals();
  g.translate(0, -0.22, 0.01);
  const handle = new THREE.TorusGeometry(0.055, 0.006, 6, 14, Math.PI);
  handle.scale(1, 1.4, 1);
  handle.translate(0, -0.13, 0.01);
  const clasp = new THREE.BoxGeometry(0.03, 0.018, 0.092);
  clasp.translate(0, -0.165, 0.01);
  return merge(g, handle, clean(clasp, () => [2.1, 1.9, 1.2]));
}

/** Coffee in a cup on a saucer. */
function cup() {
  const saucer = new THREE.CylinderGeometry(0.066, 0.045, 0.009, 20);
  saucer.translate(0, 0.005, 0);
  const body = lathe([[0.02, 0.009], [0.03, 0.02], [0.039, 0.045], [0.041, 0.062]], { segments: 18 });
  const coffee = new THREE.CircleGeometry(0.038, 18);
  coffee.rotateX(-Math.PI / 2);
  coffee.translate(0, 0.055, 0);
  const handle = new THREE.TorusGeometry(0.016, 0.0038, 6, 12);
  handle.translate(0.05, 0.038, 0);
  const white: Tint = () => [0.9, 0.89, 0.86];
  return merge(clean(saucer, white), clean(body, white), clean(handle, white), clean(coffee, (x, _y, z) => (Math.hypot(x, z) < 0.022 ? [0.75, 0.56, 0.38] : [0.32, 0.17, 0.08])));
}

export function figureParts() {
  return {
    torso: torso(), jacket: jacket(), apron: apron(),
    skirt: merge(lathe([[0.152, 0.07], [0.172, -0.04], [0.196, -0.24], [0.215, -0.42], [0.222, -0.47]], { depth: 0.76, segments: 30, fold: (a, y) => Math.sin(a * 9) * 0.009 * smooth(0, -0.4, y) })),
    head: headGeometry(), eyes: eyes(),
    hairShort: merge(hair({ edge: SHORT, thick: 0.009, crown: 0.011 }), ...brows(1.25)),
    hairParted: merge(hair({ edge: SHORT, thick: 0.013, crown: 0.017, part: 0.55 }), ...brows(1.25)),
    hairCurly: merge(hair({ edge: SHORT.map(([a, y]) => [a, y - (a > 1.5 ? 0.012 : 0)]), thick: 0.026, crown: 0.012, curl: 0.0065, strands: 0.4 }), ...brows(1.1)),
    hairBob: merge(hair({ edge: FALL(0.035), thick: 0.016, hang: true, part: 0.3 }), ...brows()),
    hairLong: merge(hair({ edge: FALL(-0.1), thick: 0.015, hang: true, part: 0 }), ...brows()),
    hairBun: merge(hair({ edge: SHORT, thick: 0.008, strands: 1.5 }), ball(0.04, 0, 0.246, -0.073, 1, 0.92, 0.95), ...brows()),
    scarf: scarf(),
    upperArm: merge(limb(0.0475, 0.0455, 0.041, J.elbow)),
    foreArm: merge(limb(0.041, 0.037, 0.029, 0.235, 0.004)),
    hand: hand(),
    thigh: merge(limb(0.084, 0.073, 0.058, J.hip - J.knee - 0.02)),
    shin: merge(limb(0.058, 0.053, 0.043, J.knee - 0.075, 0.006)),
    shoe: shoe(),
    bag: handbag(), parcel: parcel(), phone: phone(), cup: cup(),
  };
}
export type PartName = keyof ReturnType<typeof figureParts>;
export const HAIR_PARTS = ["hairShort", "hairParted", "hairCurly", "hairBob", "hairLong", "hairBun", "scarf"] as const satisfies readonly PartName[];

export interface Look {
  scale: number; skin: string; hair: string; hairStyle: (typeof HAIR_PARTS)[number]; top: string; jacket: string | null; legs: string; shoes: string;
  skirt: boolean; sleeves: boolean; bag: boolean; phone: boolean; broad: number;
}

const SKIN = ["#ecc5aa", "#dcae8e", "#c49473", "#a67757", "#83583e", "#5c4132"];
const HAIR = ["#1d1512", "#2a1c15", "#1a1413", "#4a3020", "#7a5433", "#a9875a", "#8d8781", "#5b2a1a"];
const DARK_HAIR = ["#1d1512", "#2a1c15", "#1a1413", "#33211a", "#1d1512", "#6f6a66"];
const TOPS = ["#c8ccc9", "#3c4a5a", "#7d3f3a", "#d9c7a0", "#4f6152", "#9aa7b4", "#2c2c30", "#b9714a", "#e8e5de", "#6a5570", "#89a0a0", "#c49a3a"];
const JACKETS = ["#2b3440", "#5d5142", "#3f4a3c", "#7a6a55", "#33302f", "#5a3b34", "#8a8f94"];
const LEGS = ["#2b3038", "#3d4b5e", "#5a5348", "#22242a", "#8a7d68", "#4a5568"];
const SHOES = ["#1f1b19", "#4b3325", "#d8d6d1", "#2e3238"];
const pick = <T,>(list: readonly T[], n: number) => list[n % list.length] as T;

export function lookFor(seed: number): Look {
  const b = (i: number) => (seed >>> (i * 4)) & 15;
  const soft = b(2) >= 7;
  const hairStyle = soft ? pick(["hairBob", "hairLong", "hairBun", "hairLong", "hairBob", "hairCurly", "hairBun", "scarf", "hairLong"] as const, b(2) - 7 + b(7)) : pick(["hairShort", "hairParted", "hairShort", "hairCurly", "hairParted"] as const, b(2));
  const skirt = soft && b(7) % 4 === 0;
  return {
    scale: (soft ? 0.91 : 0.97) + (b(0) / 15) * 0.1, skin: pick(SKIN, b(1)), hair: hairStyle === "scarf" ? pick(TOPS, b(3) + 3) : pick(b(1) % SKIN.length < 2 ? HAIR : DARK_HAIR, b(3)), hairStyle,
    top: pick(TOPS, b(4) + b(1)), jacket: hairStyle !== "scarf" && (b(5) + b(0)) % 5 < 2 ? pick(JACKETS, b(3) + b(6)) : null, legs: pick(LEGS, b(5)), shoes: pick(SHOES, b(6)),
    skirt, sleeves: b(5) % 3 !== 0 || hairStyle === "scarf", bag: soft && b(6) % 2 === 0, phone: (b(6) + b(4)) % 4 === 0, broad: soft ? 0.93 : 1.06,
  };
}
