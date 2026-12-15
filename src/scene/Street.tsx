"use client";
import { useMemo } from "react";
import * as THREE from "three";
import { box, fuse, glassMaterial, outdoorPaint, paint, useSurface } from "./materials";
import { Props } from "./Models";
import type { Prop } from "./plan";

const LENGTH = 64;

/** The street both shops stand on: pavement, road and the brick terrace around them. */
export function Street({ height, span, shops }: { height: number; span: number; shops: number[] }) {
  const brick = useSurface("red_brick", { tint: "#e3dcd6", outdoor: true });
  const paving = useSurface("concrete_pavement_02", { tint: "#d9d4cc" });
  const road = useSurface("asphalt_02", { tint: "#8c8f93" });
  const stone = outdoorPaint("#cdc6ba", 0.85);
  const wing = (LENGTH - span) / 2;
  const upper = 5.2;
  const g = useMemo(() => ({
    pavement: box(LENGTH, 0.16, 3.6), kerb: box(LENGTH, 0.17, 0.16, 0.02), road: box(LENGTH, 0.1, 9), far: box(LENGTH, 0.16, 90),
    upper: box(span, upper, 0.35), wing: box(wing, height + 0.2 + upper, 0.35), course: box(LENGTH, 0.14, 0.2, 0.02),
    cornice: box(LENGTH, 0.32, 0.5, 0.03), lines: fuse(Array.from({ length: 16 }, (_, i) => [box(1.6, 0.004, 0.12), -30 + i * 4, -0.147, 8.1])),
  }), [span, wing, height]);
  const base = height + 0.2;

  const windows = useMemo(() => {
    const xs: number[] = [];
    for (let x = -LENGTH / 2 + 2; x < LENGTH / 2 - 1; x += 2.55) xs.push(x);
    return xs;
  }, []);
  const openings = useMemo(() => [
    ...windows.map((x): [number, number] => [x, base + 1.05]),
    ...windows.filter((x) => Math.abs(x) > span / 2 + 1).map((x): [number, number] => [x, 0.95]),
  ], [windows, base, span]);
  const gaps = useMemo<[number, number][]>(() => shops.length < 2 ? [] : [[0, Math.abs((shops[1] ?? 0) - (shops[0] ?? 0)) - 8.55]], [shops]);
  const furniture = useMemo<Prop[]>(() => [
    { model: "street_lamp_01", at: [0, 0, 3.05], turn: Math.PI / 2 },
    { model: "street_lamp_01", at: [-15.5, 0, 3.05], turn: Math.PI / 2 }, { model: "street_lamp_01", at: [15.5, 0, 3.05], turn: Math.PI / 2 },
    ...shops.flatMap((x): Prop[] => [
      { model: "planter_box_01", at: [x + 3.6, 0, 0.52] }, { model: "potted_plant_02", at: [x + 3.6, 0.12, 0.52], scale: 0.62 },
      { model: "potted_plant_01", at: [x - 4.0, 0, 0.5], scale: 0.72 },
    ]),
  ], [shops]);

  return (
    <group>
      <mesh geometry={g.pavement} material={paving} position={[0, -0.08, 1.8]} receiveShadow />
      <mesh geometry={g.kerb} material={stone} position={[0, -0.085, 3.66]} receiveShadow castShadow />
      <mesh geometry={g.road} material={road} position={[0, -0.2, 8.2]} receiveShadow />
      <mesh geometry={g.far} material={paving} position={[0, -0.08, 57.7]} receiveShadow />
      <mesh geometry={g.lines} material={paint("#d9d8d2", 0.9)} receiveShadow />

      <mesh geometry={g.upper} material={brick} position={[0, base + upper / 2, -0.16]} castShadow receiveShadow />
      {[-1, 1].map((s) => <mesh key={s} geometry={g.wing} material={brick} position={[s * (span / 2 + wing / 2), (base + upper) / 2, -0.16]} castShadow receiveShadow />)}
      <mesh geometry={g.course} material={stone} position={[0, base + 0.12, 0.03]} castShadow />
      <mesh geometry={g.cornice} material={stone} position={[0, base + upper, 0.06]} castShadow receiveShadow />
      <Windows at={openings} />
      <Props props={furniture} indoor={false} />
      {/* Brick piers close the gaps beside and between the shops. */}
      {gaps.map(([x, w]) => <mesh key={x} geometry={box(w, base, 0.34)} material={brick} position={[x, base / 2, -0.1]} castShadow receiveShadow />)}
    </group>
  );
}

/** Every sash window on the terrace, fused into four draws: rooms, stone, timber and glass. */
function Windows({ at }: { at: [number, number][] }) {
  const g = useMemo(() => {
    const room = new THREE.PlaneGeometry(1.14, 1.8);
    const sill = box(1.36, 0.1, 0.22, 0.015), lintel = box(1.4, 0.26, 0.12, 0.015);
    const side = box(0.06, 1.8, 0.08), bar = box(1.14, 0.05, 0.07), thin = box(0.025, 1.8, 0.04);
    const z = 0.03;
    return {
      rooms: fuse(at.map(([x, y]) => [room, x, y + 0.9, z])),
      glass: fuse(at.map(([x, y]) => [room, x, y + 0.9, z + 0.03])),
      stone: fuse(at.flatMap(([x, y]) => [[sill, x, y - 0.04, z + 0.08], [lintel, x, y + 1.93, z + 0.03]] as [THREE.BufferGeometry, number, number, number][])),
      timber: fuse(at.flatMap(([x, y]) => [
        [side, x - 0.57, y + 0.9, z + 0.03], [side, x + 0.57, y + 0.9, z + 0.03], [thin, x, y + 0.9, z + 0.03],
        [bar, x, y + 0.02, z + 0.03], [bar, x, y + 0.9, z + 0.03], [bar, x, y + 1.78, z + 0.03],
      ] as [THREE.BufferGeometry, number, number, number][])),
    };
  }, [at]);
  return (
    <group>
      <mesh geometry={g.rooms} material={outdoorPaint("#1b2226", 0.12, 0.2)} />
      <mesh geometry={g.glass} material={glassMaterial()} />
      <mesh geometry={g.stone} material={outdoorPaint("#cdc6ba", 0.85)} castShadow />
      <mesh geometry={g.timber} material={outdoorPaint("#ece8df", 0.5)} />
    </group>
  );
}
