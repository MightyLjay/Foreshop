"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { rng } from "@/engine/random";
import { clock } from "@/state/clock";
import { glow } from "./Dressing";
import { dusk } from "@/state/clock";
import { drawTexture, fuse, useRelease, type Piece } from "./materials";
import { Faces, frame, PARK, PARK_LAMPS, planPark, tone, type Tone } from "./layout";
import { Trees } from "./Trees";

type V3 = [number, number, number];
type Draw = (c: CanvasRenderingContext2D) => void;
const repeating = (w: number, h: number, perMetre: number, draw: Draw) => {
  const t = drawTexture(w, h, draw);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(perMetre, perMetre);
  t.anisotropy = 4;
  return t;
};
const grass: Draw = (c) => {
  const next = rng(8);
  c.fillStyle = "#d4d8c4";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const v = 165 + next() * 90,
      x = next() * 256,
      y = next() * 256;
    c.strokeStyle = `rgb(${v},${v},${v * 0.86})`;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + next() * 5 - 2.5, y - 3 - next() * 6);
    c.stroke();
  }
};
const grit: Draw = (c) => {
  const next = rng(6);
  c.fillStyle = "#e4e0d8";
  c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) {
    const v = 190 + next() * 65;
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.fillRect(next() * 128, next() * 128, 1.6, 1.6);
  }
};
const bloom: Draw = (c) => {
  const next = rng(12);
  c.fillStyle = "#3c5427";
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    c.fillStyle = `hsl(${90 + next() * 20} ${30 + next() * 18}% ${18 + next() * 18}%)`;
    c.fillRect(next() * 256, next() * 256, 5, 3);
  }
  // Planted in drifts of one colour.
  for (let i = 0; i < 46; i++) {
    const x = next() * 256,
      y = next() * 256,
      color = ["#d8503c", "#f2bd3f", "#f6f1e6", "#c2477d", "#8c62b5"][i % 5]!;
    for (let k = 0; k < 13; k++) {
      c.fillStyle = color;
      c.beginPath();
      c.arc((x + next() * 46) % 256, (y + next() * 40) % 256, 3 + next() * 2.6, 0, 7);
      c.fill();
    }
  }
};
const leafy: Draw = (c) => {
  const next = rng(19);
  c.fillStyle = "#8f9a7c";
  c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 130 + next() * 125;
    c.fillStyle = `rgb(${v},${v},${v * 0.8})`;
    c.beginPath();
    c.ellipse(next() * 128, next() * 128, 4, 2.2, next() * 3, 0, 7);
    c.fill();
  }
};

const PATHS = [-64, 0, 64];
function buildPark() {
  const lawn = new Faces(),
    path = new Faces(),
    plain = new Faces(),
    beds = new Faces(),
    hedge = new Faces();
  const { front, back, half, walk } = PARK,
    gravel = tone("#bfb094"),
    white: Tone = [1, 1, 1];
  // Mown in stripes.
  for (let x = -half; x < half; x += 4)
    lawn.flat(x, x + 4, back, front, 0.01, tone(Math.round(x / 4) % 2 ? "#6c7d48" : "#788a52"));
  path.flat(-half, half, walk + 1.5, walk - 1.5, 0.03, gravel);
  for (const x of PATHS) {
    path.flat(x - 1.5, x + 1.5, back, front - 0.2, 0.034, gravel);
    for (let i = 0; i < 40; i++) {
      const at = (k: number): V3 => [
          x + Math.sin((k / 40) * 6.2832) * 6,
          0.038,
          walk + Math.cos((k / 40) * 6.2832) * 6,
        ],
        a = at(i),
        b = at(i + 1);
      path.tri([x, 0.038, walk], a, b, gravel, [x, walk, a[0], a[2], b[0], b[2]]);
    }
  }
  // A clipped hedge, open where the paths meet the road.
  for (const [x0, x1] of [
    [-half, -66.5],
    [-61.5, -2.4],
    [2.4, 61.5],
    [66.5, half],
  ] as const)
    for (let x = x0; x < x1; x += 3) {
      const P = frame(0, front + 0.35),
        e = Math.min(x1, x + 3),
        low = tone("#3c5228", 0.6),
        high = tone("#587436", 0.9 + ((Math.abs(x) * 7.3) % 1) * 0.15);
      hedge.quad(P(x, 0, 0.35), P(e, 0, 0.35), P(e, 0.62, 0.3), P(x, 0.62, 0.3), [low, high], [x, 0, e, 0.62]);
      hedge.quad(P(x, 0.62, 0.3), P(e, 0.62, 0.3), P(e, 0.62, -0.3), P(x, 0.62, -0.3), high, [x, 0, e, 0.6]);
    }
  // Flower beds and benches along the walk.
  const bed = (x: number, z: number, wide: number, deep: number) => {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 6.2832,
        b = ((k + 1) / 24) * 6.2832,
        at = (t: number, r: number, y: number): V3 => [x + Math.sin(t) * r * wide, y, z + Math.cos(t) * r * deep];
      // Seen from above, so the flowers keep their shape on the slopes.
      const face = (p: V3, q: V3, r: V3) => beds.tri(p, q, r, white, [p[0], p[2], q[0], q[2], r[0], r[2]]);
      face(at(a, 1, 0.04), at(b, 1, 0.04), at(b, 0.62, 0.3));
      face(at(a, 1, 0.04), at(b, 0.62, 0.3), at(a, 0.62, 0.3));
      face(at(a, 0.62, 0.3), at(b, 0.62, 0.3), at(0, 0, 0.42));
    }
  };
  for (const x of PATHS) bed(x, walk, 2.6, 2.6);
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const x = s * (11.5 + i * 11.5);
      bed(x, walk - 4.2, 2.7, 1.25);
      const B = frame(x + s * 5.6, walk - 2.3),
        wood = tone("#8b6a48"),
        iron = tone("#22272a");
      plain.quad(B(-0.9, 0.42, 0.5), B(0.9, 0.42, 0.5), B(0.9, 0.42, 0), B(-0.9, 0.42, 0), wood);
      for (const y of [0.6, 0.8])
        plain.quad(B(-0.9, y, 0), B(0.9, y, 0), B(0.9, y + 0.13, -0.03), B(-0.9, y + 0.13, -0.03), wood);
      for (const u of [-0.75, 0.75])
        plain.quad(B(u - 0.04, 0, 0.4), B(u + 0.04, 0, 0.4), B(u + 0.04, 0.42, 0.4), B(u - 0.04, 0.42, 0.4), iron);
    }
  return {
    lawn: lawn.build(),
    path: path.build(),
    plain: plain.build(),
    beds: beds.build(),
    hedge: hedge.build(),
    pools: fuse(
      PARK_LAMPS.map(([x, z]): Piece => [new THREE.PlaneGeometry(9, 7.5).rotateX(-Math.PI / 2), x, 0.06, z + 0.4]),
    ),
  };
}

/** The park across the road. Its trees step aside when they would hide the shops. */
export function Park() {
  const trees = useMemo(() => planPark(), []);
  const g = useRelease(useMemo(() => buildPark(), []));
  const maps = useRelease(
    useMemo(
      () => ({
        grass: repeating(256, 256, 1 / 2.2, grass),
        grit: repeating(128, 128, 1 / 1.5, grit),
        bloom: repeating(256, 256, 0.4, bloom),
        leafy: repeating(128, 128, 1, leafy),
      }),
      [],
    ),
  );
  const m = useRelease(
    useMemo(
      () => ({
        lawn: new THREE.MeshStandardMaterial({ map: maps.grass, vertexColors: true, roughness: 1 }),
        path: new THREE.MeshStandardMaterial({ map: maps.grit, vertexColors: true, roughness: 1 }),
        plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }),
        beds: new THREE.MeshStandardMaterial({ map: maps.bloom, roughness: 0.9 }),
        hedge: new THREE.MeshStandardMaterial({ map: maps.leafy, vertexColors: true, roughness: 0.9 }),
        pools: new THREE.MeshBasicMaterial({
          map: glow(),
          color: "#ffb86b",
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      }),
      [maps],
    ),
  );
  useFrame(() => {
    m.pools.opacity = dusk(clock.time / 3600) * 0.3;
  });
  return (
    <group>
      <mesh geometry={g.lawn} material={m.lawn} receiveShadow />
      <mesh geometry={g.path} material={m.path} receiveShadow />
      <mesh geometry={g.plain} material={m.plain} />
      <mesh geometry={g.beds} material={m.beds} />
      <mesh geometry={g.hedge} material={m.hedge} />
      <mesh geometry={g.pools} material={m.pools} renderOrder={3} />
      <Trees at={trees} yields />
    </group>
  );
}
