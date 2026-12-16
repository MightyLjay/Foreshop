"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { rng } from "@/engine/random";
import { clock, dusk } from "@/state/clock";
import { Birds } from "./Birds";
import { Parked, Traffic } from "./Cars";
import { drawTexture, fuse, useRelease, type Piece } from "./materials";
import { Park } from "./Park";
import { CELL, drawRooms, ROOMS } from "./rooms";
import { buildTown, CLOCK_FACE, planTrees } from "./layout";
import { Passers } from "./People";
import { Trees } from "./Trees";

/** The neighbourhood behind and beside the shops, and the park in front of them. With `still`, nobody drives or walks there. */
export function Town({ top, still }: { top: number; still: boolean }) {
  const g = useRelease(
    useMemo(() => {
      const t = buildTown(top);
      return {
        walls: t.walls.build(),
        roofs: t.roofs.build(),
        plain: t.plain.build(),
        panes: t.panes.build(),
        lamps: t.lamps.build(),
        ground: t.ground.build(),
      };
    }, [top]),
  );
  const maps = useRelease(
    useMemo(
      () => ({
        bricks: tiled(drawTexture(256, 256, drawBricks), 1 / 2.4),
        slates: tiled(drawTexture(256, 256, drawSlates), 1 / 2.6),
        view: drawTexture(CELL.w * TILES, CELL.h, (c) => drawPanes(c, false)),
        light: drawTexture(CELL.w * TILES, CELL.h, (c) => drawPanes(c, true)),
      }),
      [],
    ),
  );
  const m = useRelease(
    useMemo(
      () => ({
        walls: new THREE.MeshStandardMaterial({ map: maps.bricks, vertexColors: true, roughness: 0.95 }),
        roofs: new THREE.MeshStandardMaterial({
          map: maps.slates,
          vertexColors: true,
          roughness: 0.7,
          side: THREE.DoubleSide,
        }),
        plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }),
        panes: new THREE.MeshStandardMaterial({
          map: maps.view,
          emissive: "#ffffff",
          emissiveMap: maps.light,
          emissiveIntensity: 0,
          roughness: 0.35,
        }),
        lamps: new THREE.MeshStandardMaterial({ color: "#e9e2d2", emissive: "#ffc987", emissiveIntensity: 0 }),
        ground: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
      }),
      [maps],
    ),
  );
  useFrame(() => {
    const d = dusk(clock.time / 3600);
    m.panes.emissiveIntensity = 0.12 + d * 1.1;
    m.lamps.emissiveIntensity = d * 3.4;
  });
  const trees = useMemo(() => planTrees(), []);
  return (
    <group>
      <mesh geometry={g.ground} material={m.ground} receiveShadow />
      <mesh geometry={g.walls} material={m.walls} receiveShadow />
      <mesh geometry={g.roofs} material={m.roofs} receiveShadow />
      <mesh geometry={g.plain} material={m.plain} />
      <mesh geometry={g.panes} material={m.panes} />
      <mesh geometry={g.lamps} material={m.lamps} />
      <TownClock />
      <Trees at={trees} />
      <Parked />
      {!still && (
        <>
          <Traffic />
          <Passers />
          <Birds />
        </>
      )}
      <Park />
    </group>
  );
}

const TILES = ROOMS + 1;
/** Makes a drawing repeat. The size is in copies per metre. */
function tiled(t: THREE.Texture, perMetre: number) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(perMetre, perMetre);
  t.anisotropy = 4;
  return t;
}

/** Light bricks with pale joints. Each house brings its own colour. */
function drawBricks(c: CanvasRenderingContext2D) {
  const next = rng(3),
    w = 32,
    h = 256 / 24;
  c.fillStyle = "#cfcac2";
  c.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 24; y++)
    for (let x = -1; x < 8; x++) {
      const v = 205 + next() * 50;
      c.fillStyle = `rgb(${v},${v - 4},${v - 8})`;
      c.fillRect(x * w + (y % 2) * 16 + 1.5, y * h + 1, w - 3, h - 2);
    }
}
function drawSlates(c: CanvasRenderingContext2D) {
  const next = rng(4),
    rows = 10,
    h = 256 / rows,
    w = 256 / 8;
  for (let y = 0; y < rows; y++)
    for (let x = -1; x < 8; x++) {
      const v = 178 + next() * 72,
        left = x * w + (y % 2) * (w / 2);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.fillRect(left, y * h, w, h);
      c.fillStyle = "rgba(0,0,0,.42)";
      c.fillRect(left, y * h, 1.5, h);
      c.fillRect(left, y * h + h - 3, w, 3);
    }
}
/** Eight sash windows in stone surrounds and one shop window, on one sheet. */
function drawPanes(c: CanvasRenderingContext2D, glowing: boolean) {
  const { w, h } = CELL,
    rooms = document.createElement("canvas");
  rooms.width = w * ROOMS;
  rooms.height = h;
  const r = rooms.getContext("2d");
  if (r) drawRooms(r, glowing);
  for (let i = 0; i < ROOMS; i++) {
    const x = i * w,
      edge = 15,
      top = 24,
      foot = 17,
      tall = h - top - foot;
    c.fillStyle = glowing ? "#000" : "#d3cbbd";
    c.fillRect(x, 0, w, h);
    c.fillStyle = glowing ? "#000" : "#f1eee7";
    c.fillRect(x + edge - 5, top - 5, w - edge * 2 + 10, tall + 10);
    c.drawImage(rooms, i * w, 0, w, h, x + edge + 3, top + 3, w - edge * 2 - 6, tall - 6);
    c.fillStyle = glowing ? "#000" : "#f1eee7";
    c.fillRect(x + w / 2 - 3, top, 6, tall);
    c.fillRect(x + edge, top + tall / 2 - 5, w - edge * 2, 10);
  }
  const x = ROOMS * w,
    next = rng(14);
  if (glowing) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#ffd7a0");
    g.addColorStop(0.6, "#c98d4e");
    g.addColorStop(1, "#5a3718");
    c.fillStyle = g;
  } else c.fillStyle = "#3a3a36";
  c.fillRect(x, 0, w, h);
  // Three shelves of goods.
  for (let y = 0; y < 3; y++)
    for (let k = 0; k < 13; k++) {
      const v = next(),
        tall = 18 + v * 30;
      c.fillStyle = glowing
        ? `rgba(60,32,14,${0.3 + v * 0.4})`
        : ["#9b7f5d", "#7d4b3c", "#b7ac93", "#58645d", "#8d8a7c"][Math.floor(v * 5)]!;
      c.fillRect(x + 4 + k * 12, 92 + y * 58 - tall, 9, tall);
    }
  c.fillStyle = glowing ? "#2a170a" : "#22211f";
  for (let y = 0; y < 3; y++) c.fillRect(x, 92 + y * 58, w, 5);
  c.fillStyle = glowing ? "#000" : "#e7e1d4";
  for (const k of [0, 0.33, 0.66, 0.985]) c.fillRect(x + k * w, 0, 3, h);
  c.fillRect(x, 0, w, 5);
  c.fillRect(x, h - 8, w, 8);
}

/** The town hall clock tells the simulated time. */
function TownClock() {
  const hour = useRef<THREE.Mesh>(null),
    minute = useRef<THREE.Mesh>(null);
  const g = useRelease(
    useMemo(() => {
      const r = CLOCK_FACE.r,
        hand = (l: number, w: number) => new THREE.PlaneGeometry(w, l).translate(0, l * 0.42, 0);
      return {
        rim: new THREE.CircleGeometry(r * 1.14, 32),
        face: new THREE.CircleGeometry(r, 32),
        hour: hand(r * 0.62, 0.16),
        minute: hand(r * 0.9, 0.11),
        ticks: fuse(
          Array.from({ length: 12 }, (_, i): Piece => [
            new THREE.PlaneGeometry(0.07, 0.24).translate(0, r * 0.84, 0).rotateZ((i / 12) * Math.PI * 2),
            0,
            0,
            0,
          ]),
        ),
      };
    }, []),
  );
  const m = useRelease(
    useMemo(
      () => ({
        face: new THREE.MeshStandardMaterial({
          color: "#f7f2e6",
          emissive: "#ffe9c4",
          emissiveIntensity: 0,
          roughness: 0.6,
        }),
        dark: new THREE.MeshStandardMaterial({ color: "#1d2326", roughness: 0.6 }),
      }),
      [],
    ),
  );
  useFrame(() => {
    m.face.emissiveIntensity = dusk(clock.time / 3600) * 0.9;
    if (minute.current) minute.current.rotation.z = -((clock.time / 3600) % 1) * Math.PI * 2;
    if (hour.current) hour.current.rotation.z = -((clock.time / 43200) % 1) * Math.PI * 2;
  });
  return (
    <group position={[CLOCK_FACE.x, CLOCK_FACE.y, CLOCK_FACE.z]}>
      <mesh geometry={g.rim} material={m.dark} />
      <mesh geometry={g.face} material={m.face} position={[0, 0, 0.05]} />
      <mesh geometry={g.ticks} material={m.dark} position={[0, 0, 0.1]} />
      <mesh ref={hour} geometry={g.hour} material={m.dark} position={[0, 0, 0.15]} />
      <mesh ref={minute} geometry={g.minute} material={m.dark} position={[0, 0, 0.2]} />
    </group>
  );
}
