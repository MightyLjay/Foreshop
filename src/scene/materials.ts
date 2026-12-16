"use client";
import { useTexture } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { asIndoor, asOutdoor } from "./lighting";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** How many metres one copy of each texture covers. */
const TILE: Record<string, number> = {
  herringbone_parquet: 1.6,
  laminate_floor_02: 2.2,
  floor_tiles_06: 2.4,
  beige_wall_001: 2.5,
  long_white_tiles: 1.3,
  red_brick: 1.9,
  whitewashed_brick: 2,
  concrete_pavement_02: 2.6,
  asphalt_02: 3.5,
  oak_veneer_01: 1.8,
  natural_walnut_veneer: 1.4,
  marble_01: 1.6,
};

export interface SurfaceOptions {
  tint?: string;
  roughness?: number;
  normal?: number;
  indoor?: boolean;
  outdoor?: boolean;
  painted?: boolean;
}

export const surfaceFiles = (id: string) => ["color", "normal", "arm"].map((n) => `/assets/textures/${id}/${n}.webp`);
/** Real scanned surface. Pair it with geometry from `box` or `plane`, whose UVs are in metres. */
export function useSurface(id: string, o: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  const [color, normal, arm] = useTexture(surfaceFiles(id)) as [THREE.Texture, THREE.Texture, THREE.Texture];
  const surface = useMemo(() => {
    const repeat = 1 / (TILE[id] ?? 2);
    const own = [color, normal, arm].map((t, i) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(repeat, repeat);
      c.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      c.anisotropy = 8;
      c.needsUpdate = true;
      return c;
    }) as [THREE.Texture, THREE.Texture, THREE.Texture];
    const material = new THREE.MeshStandardMaterial({
      map: o.painted ? null : own[0],
      normalMap: own[1],
      roughnessMap: own[2],
      metalness: 0,
      color: o.tint ?? "#ffffff",
      roughness: o.roughness ?? 1,
      normalScale: new THREE.Vector2(o.normal ?? 1, o.normal ?? 1),
    });
    return { material: o.indoor ? asIndoor(material) : o.outdoor ? asOutdoor(material) : material, own };
  }, [id, color, normal, arm, o.tint, o.roughness, o.normal, o.indoor, o.outdoor, o.painted]);
  return useRelease(surface).material;
}

/** Box whose texture coordinates are real metres, so bricks and planks never stretch. */
export function box(w: number, h: number, d: number, bevel = 0): THREE.BufferGeometry {
  const g = bevel > 0 ? beveled(w, h, d, bevel) : new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position!,
    n = g.attributes.normal!,
    uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i) + d / 2, p.getY(i) + h / 2);
    else if (ay >= az) uv.setXY(i, p.getX(i) + w / 2, p.getZ(i) + d / 2);
    else uv.setXY(i, p.getX(i) + w / 2, p.getY(i) + h / 2);
  }
  uv.needsUpdate = true;
  return g;
}

function beveled(w: number, h: number, d: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2 - r,
    y = h / 2 - r;
  s.moveTo(-x, -h / 2);
  s.lineTo(x, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -y);
  s.lineTo(w / 2, y);
  s.quadraticCurveTo(w / 2, h / 2, x, h / 2);
  s.lineTo(-x, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, y);
  s.lineTo(-w / 2, -y);
  s.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.001, d - 2 * r),
    bevelEnabled: true,
    bevelSize: 0,
    bevelThickness: r,
    bevelSegments: 1,
    curveSegments: 3,
  });
  g.translate(0, 0, -(d - 2 * r) / 2);
  g.computeVertexNormals();
  return g;
}

const simple = new Map<string, THREE.MeshStandardMaterial>();
/** Paint and trim on the outside of the building. */
export function outdoorPaint(color: string, roughness = 0.5, metalness = 0): THREE.MeshStandardMaterial {
  const key = `out|${color}|${roughness}|${metalness}`;
  let m = simple.get(key);
  if (!m) simple.set(key, (m = asOutdoor(new THREE.MeshStandardMaterial({ color, roughness, metalness }))));
  return m;
}

/** Shared plain materials for paint, metal and plastic. */
export function paint(color: string, roughness = 0.5, metalness = 0, indoor = false): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}|${indoor}`;
  let m = simple.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    // Polished metal needs something to reflect, so it keeps more of the sky.
    if (indoor) asIndoor(m, metalness > 0.5 ? 2.6 : 1);
    simple.set(key, m);
  }
  return m;
}

let glass: THREE.MeshStandardMaterial | null = null;
/** Nearly invisible face on, with a soft sky reflection. */
export function glassMaterial() {
  glass ??= new THREE.MeshStandardMaterial({
    color: "#0e1514",
    transparent: true,
    opacity: 0.1,
    roughness: 0.04,
    metalness: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return glass;
}

function free(thing: unknown) {
  if (!thing || typeof thing !== "object") return;
  if ("dispose" in thing && typeof thing.dispose === "function") thing.dispose();
  else for (const part of Object.values(thing)) free(part);
}
/**
 * Frees shapes, drawings and materials on the graphics card when they are replaced or no longer shown.
 * Three.js never does this by itself, so editing a shop for a while would slowly fill the memory.
 */
export function useRelease<T>(thing: T): T {
  useEffect(() => () => free(thing), [thing]);
  return thing;
}

/** A flat sign or board drawn with the app's own typeface. */
export function drawTexture(
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  if (c) draw(c);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Joins many still pieces that share a material into one, so the graphics card draws them once. */
export type Piece = [geometry: THREE.BufferGeometry, x: number, y: number, z: number];
export function fuse(pieces: Piece[]): THREE.BufferGeometry {
  const copies = pieces.map(([g, x, y, z]) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    for (const name of Object.keys(c.attributes))
      if (!["position", "normal", "uv"].includes(name)) c.deleteAttribute(name);
    return c.translate(x, y, z);
  });
  const out = mergeGeometries(copies);
  for (const c of copies) c.dispose();
  return out ?? new THREE.BufferGeometry();
}
