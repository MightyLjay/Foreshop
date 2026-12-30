"use client";
import { useFrame } from "@react-three/fiber";
import { memo, useMemo } from "react";
import * as THREE from "three";
import { clock, dusk } from "@/state/clock";
import { Bicycle, glow, Tree } from "./Dressing";
import { asOutdoor } from "./lighting";
import { box, drawTexture, fuse, outdoorPaint, useRelease, useSurface, type Piece } from "./materials";
import { Props } from "./Models";
import type { Prop } from "./plan";
import { CELL, drawRooms, ROOMS } from "./rooms";
import { BLOCK, COLUMNS, HOUSE, PARK } from "./layout";
import { Town } from "./Town";

const LENGTH = 64;
const LAMPS = [0, -15.5, 15.5];
/** The road runs on past the houses in both directions. */
const ROAD = 380;

/** The street the shops stand on: pavement, road, the brick terrace around them and the town beyond. Nothing here depends on what a shop sells, so it is only drawn again when a rival joins the row. */
export const Street = memo(function Street({
  height,
  left,
  right,
  shops,
  still = false,
}: {
  height: number;
  /** Where the row of shops starts and ends. */
  left: number;
  right: number;
  /** The middle of every shop, from left to right. */
  shops: number[];
  still?: boolean;
}) {
  const brick = useSurface("red_brick", { tint: "#e3dcd6", outdoor: true });
  const paving = useSurface("concrete_pavement_02", { tint: "#d9d4cc" });
  const road = useSurface("asphalt_02", { tint: "#b4b5b6" });
  const stone = outdoorPaint("#cdc6ba", 0.85);
  const wide = right - left;
  // A third shop takes the place of the lamp and the tree in front of it.
  const third = shops.length > 2;
  const lamps = useMemo(() => (third ? [0, -15.5, right + 1.4] : LAMPS), [third, right]);
  const upper = 5.2;
  const base = height + 0.2;
  const top = base + upper;
  const g = useRelease(
    useMemo(
      () => ({
        // Side streets interrupt the pavement between blocks.
        pavement: fuse(COLUMNS.map((c): Piece => [box(LENGTH + 4.2, 0.16, 3.6), c * BLOCK.across, 0, 0])),
        kerb: fuse(COLUMNS.map((c): Piece => [box(LENGTH + 4.2, 0.17, 0.16, 0.02), c * BLOCK.across, 0, 0])),
        road: box(ROAD, 0.1, 9),
        far: box(ROAD, 0.16, PARK.front - 12.7),
        edge: box(ROAD, 0.17, 0.16, 0.02),
        paint: fuse([
          ...Array.from({ length: 45 }, (_, i): Piece => [
            new THREE.PlaneGeometry(2.2, 0.12).rotateX(-Math.PI / 2),
            -132 + i * 6,
            0,
            8.2,
          ]),
          // Zebra crossings at the corners.
          ...[-29.5, 29.5].flatMap((x) =>
            Array.from({ length: 8 }, (_, i): Piece => [
              new THREE.PlaneGeometry(2.6, 0.56).rotateX(-Math.PI / 2),
              x,
              0,
              4.25 + i * 1.13,
            ]),
          ),
        ]),
        // Side walls of the terrace, up to the ridge.
        flank: new THREE.ExtrudeGeometry(
          new THREE.Shape(
            [
              [0, 0],
              [HOUSE.depth, 0],
              [HOUSE.depth, top - 0.15],
              [HOUSE.depth / 2 + 0.17, top + 2.2],
              [0.34, top - 0.15],
              [0.34, top + 0.6],
              [0, top + 0.6],
            ].map(([x, y]) => new THREE.Vector2(x, y)),
          ),
          { depth: 0.3, bevelEnabled: false },
        ).rotateY(Math.PI / 2),
        upper: box(wide, upper, 0.35),
        wings: fuse([
          [box(LENGTH / 2 + left, top, 0.35), (left - LENGTH / 2) / 2, top / 2, -0.16],
          [box(LENGTH / 2 - right, top, 0.35), (right + LENGTH / 2) / 2, top / 2, -0.16],
        ]),
        course: box(LENGTH, 0.14, 0.2, 0.02),
        // Cornice with a row of small blocks under it.
        cornice: fuse([
          [box(LENGTH, 0.14, 0.56, 0.02), 0, top + 0.13, 0.08],
          [box(LENGTH, 0.16, 0.34, 0.02), 0, top - 0.02, 0.0],
          ...Array.from({ length: Math.floor(LENGTH / 0.42) }, (_, i): Piece => [
            box(0.13, 0.13, 0.16),
            -LENGTH / 2 + 0.2 + i * 0.42,
            top - 0.01,
            0.2,
          ]),
        ]),
        // The wall runs up past the gutter and hides most of the roof from the pavement.
        parapet: box(LENGTH, 0.42, 0.3),
        coping: box(LENGTH, 0.07, 0.42, 0.02),
      }),
      [wide, left, right, top],
    ),
  );

  const windows = useMemo(() => {
    const xs: number[] = [];
    for (let x = -LENGTH / 2 + 2; x < LENGTH / 2 - 1; x += 2.55) xs.push(x);
    return xs;
  }, []);
  // Every third opening beside the shops is somebody's front door.
  const ground = useMemo(() => windows.filter((x) => x < left - 1 || x > right + 1), [windows, left, right]);
  const doors = useMemo(() => {
    const after = ground.filter((x) => x > 0),
      before = ground.filter((x) => x < 0).reverse();
    return [...after.filter((_, i) => i % 3 === 1), ...before.filter((_, i) => i % 3 === 1)];
  }, [ground]);
  const openings = useMemo(
    () => [
      ...windows.map((x): [number, number] => [x, base + 1.05]),
      ...ground.filter((x) => !doors.includes(x)).map((x): [number, number] => [x, 0.95]),
    ],
    [windows, ground, doors, base],
  );
  const pipes = useMemo(() => [left - 0.32, left - 12.6, right + 0.32, right + 12.6], [left, right]);
  const pier = useRelease(
    useMemo(
      () => (shops.length < 2 ? null : box(Math.abs((shops[1] ?? 0) - (shops[0] ?? 0)) - 8.55, base, 0.34)),
      [shops, base],
    ),
  );
  const furniture = useMemo<Prop[]>(
    () => [
      ...lamps.map((x): Prop => ({ model: "street_lamp_01", at: [x, 0, 3.05], turn: Math.PI / 2 })),
      ...shops.flatMap((x): Prop[] => [
        { model: "planter_box_01", at: [x + 3.6, 0, 0.52] },
        { model: "potted_plant_02", at: [x + 3.6, 0.12, 0.52], scale: 0.62 },
      ]),
      ...doors.map((x): Prop => ({ model: "potted_plant_01", at: [x + 0.95, 0, 0.42], scale: 0.62 })),
    ],
    [shops, doors, lamps],
  );

  return (
    <group>
      <mesh geometry={g.pavement} material={paving} position={[0, -0.08, 1.8]} receiveShadow />
      <mesh geometry={g.kerb} material={stone} position={[0, -0.085, 3.66]} receiveShadow castShadow />
      <mesh geometry={g.road} material={road} position={[0, -0.2, 8.2]} receiveShadow />
      <mesh geometry={g.paint} material={outdoorPaint("#d8d4c8", 0.9)} position={[0, -0.142, 0]} receiveShadow />
      <mesh geometry={g.edge} material={stone} position={[0, -0.085, 12.74]} receiveShadow />
      <mesh geometry={g.far} material={paving} position={[0, -0.08, (12.7 + PARK.front) / 2]} receiveShadow />

      <mesh
        geometry={g.upper}
        material={brick}
        position={[(left + right) / 2, base + upper / 2, -0.16]}
        castShadow
        receiveShadow
      />
      <mesh geometry={g.wings} material={brick} castShadow receiveShadow />
      <mesh geometry={g.course} material={stone} position={[0, base + 0.12, 0.03]} castShadow />
      <mesh geometry={g.cornice} material={stone} castShadow receiveShadow />
      <mesh geometry={g.parapet} material={brick} position={[0, top + 0.41, -0.18]} castShadow receiveShadow />
      <mesh geometry={g.coping} material={stone} position={[0, top + 0.65, -0.18]} castShadow receiveShadow />
      {[-LENGTH / 2, LENGTH / 2 - 0.3].map((x) => (
        <mesh key={x} geometry={g.flank} material={brick} position={[x, 0, 0]} receiveShadow />
      ))}
      <Town top={top} still={still} />
      <Windows at={openings} />
      <FrontDoors at={doors} />
      <Pipes at={pipes} top={top} />
      <Props props={furniture} indoor={false} />
      <Lanterns at={lamps} />
      <Tree at={[-11.6, 0, 2.5]} seed={3} />
      {!third && <Tree at={[11.6, 0, 2.5]} seed={8} size={1.06} />}
      <Tree at={[-21, 0, 2.5]} seed={5} size={1.1} />
      <Tree at={[21, 0, 2.5]} seed={2} />
      <Bicycle at={[left - 3.1, 0.02, 0.28]} turn={0.04} />
      {/* A brick pier closes each gap between two shops. */}
      {pier &&
        shops
          .slice(1)
          .map((x, i) => (
            <mesh
              key={x}
              geometry={pier}
              material={brick}
              position={[(x + shops[i]!) / 2, base / 2, -0.1]}
              castShadow
              receiveShadow
            />
          ))}
    </group>
  );
});

/** Every sash window on the terrace, fused into four draws: rooms, stone, timber and glass. */
function Windows({ at }: { at: [number, number][] }) {
  const g = useRelease(
    useMemo(() => {
      const room = new THREE.PlaneGeometry(1.14, 1.8);
      const sill = box(1.36, 0.1, 0.22, 0.015),
        lintel = box(1.4, 0.26, 0.12, 0.015),
        key = box(0.2, 0.32, 0.16, 0.015);
      const side = box(0.06, 1.8, 0.08),
        bar = box(1.14, 0.05, 0.07),
        thin = box(0.025, 1.8, 0.04);
      const z = 0.03;
      return {
        rooms: fuse(
          at.map(([x, y], i): Piece => {
            const r = room.clone(),
              uv = r.attributes.uv!,
              n = (i * 5 + Math.floor(i / 7)) % ROOMS;
            for (let k = 0; k < uv.count; k++) uv.setX(k, (n + 0.01 + uv.getX(k) * 0.98) / ROOMS);
            return [r, x, y + 0.9, z];
          }),
        ),
        glass: fuse(at.map(([x, y]) => [room, x, y + 0.9, z + 0.03])),
        stone: fuse(
          at.flatMap(
            ([x, y]) =>
              [
                [sill, x, y - 0.04, z + 0.08],
                [lintel, x, y + 1.93, z + 0.03],
                [key, x, y + 1.95, z + 0.04],
              ] as Piece[],
          ),
        ),
        timber: fuse(
          at.flatMap(
            ([x, y]) =>
              [
                [side, x - 0.57, y + 0.9, z + 0.03],
                [side, x + 0.57, y + 0.9, z + 0.03],
                [thin, x, y + 0.9, z + 0.03],
                [bar, x, y + 0.02, z + 0.03],
                [bar, x, y + 0.9, z + 0.03],
                [bar, x, y + 1.78, z + 0.03],
              ] as Piece[],
          ),
        ),
      };
    }, [at]),
  );
  const rooms = useMemo(
    () =>
      asOutdoor(
        new THREE.MeshStandardMaterial({
          map: drawTexture(CELL.w * ROOMS, CELL.h, (c) => drawRooms(c, false)),
          emissive: "#ffffff",
          emissiveMap: drawTexture(CELL.w * ROOMS, CELL.h, (c) => drawRooms(c, true)),
          emissiveIntensity: 0,
          roughness: 0.9,
        }),
      ),
    [],
  );
  // Clear glass over the rooms, with a stronger sky reflection than the shop windows have.
  const pane = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#10191b",
        transparent: true,
        opacity: 0.3,
        roughness: 0.05,
        metalness: 0.2,
        depthWrite: false,
      }),
    [],
  );
  useFrame(() => {
    rooms.emissiveIntensity = dusk(clock.time / 3600) * 0.85;
  });
  return (
    <group>
      <mesh geometry={g.rooms} material={rooms} />
      <mesh geometry={g.glass} material={pane} renderOrder={2} />
      <mesh geometry={g.stone} material={outdoorPaint("#cdc6ba", 0.85)} castShadow receiveShadow />
      <mesh geometry={g.timber} material={outdoorPaint("#ece8df", 0.5)} />
    </group>
  );
}

const DOOR_COLORS = ["#6d2f2b", "#2b3136", "#a2762f", "#58606a", "#7b4a55", "#3d3a36"];
/** Panelled front doors with a stone surround, a step and a window above. */
function FrontDoors({ at }: { at: number[] }) {
  const g = useRelease(
    useMemo(() => {
      const panel = (w: number, h: number, x: number, y: number): Piece[] => [
        [box(w, 0.025, 0.02), x, y + h / 2, 0.045],
        [box(w, 0.025, 0.02), x, y - h / 2, 0.045],
        [box(0.025, h, 0.02), x - w / 2, y, 0.045],
        [box(0.025, h, 0.02), x + w / 2, y, 0.045],
      ];
      return {
        stone: fuse(
          at.flatMap((x): Piece[] => [
            [box(0.2, 2.75, 0.22, 0.015), x - 0.62, 1.37, 0.08],
            [box(0.2, 2.75, 0.22, 0.015), x + 0.62, 1.37, 0.08],
            [box(1.6, 0.26, 0.34, 0.02), x, 2.86, 0.13],
            [box(1.5, 0.15, 0.62, 0.02), x, 0.04, 0.3],
          ]),
        ),
        leaf: fuse([
          [box(0.98, 2.06, 0.06), 0, 1.14, 0],
          ...panel(0.34, 0.72, -0.23, 1.68),
          ...panel(0.34, 0.72, 0.23, 1.68),
          ...panel(0.34, 0.62, -0.23, 0.62),
          ...panel(0.34, 0.62, 0.23, 0.62),
        ]),
        brass: fuse([
          [new THREE.SphereGeometry(0.032, 12, 10), 0, 1.12, 0.075],
          [box(0.2, 0.045, 0.012, 0.004), 0, 1.22, 0.04],
          [new THREE.TorusGeometry(0.045, 0.008, 8, 18), 0, 1.5, 0.05],
        ]),
        light: fuse(at.map((x): Piece => [new THREE.PlaneGeometry(0.98, 0.42), x, 2.5, 0.05])),
      };
    }, [at]),
  );
  const pane = useMemo(
    () =>
      new THREE.MeshStandardMaterial({ color: "#232b2e", roughness: 0.1, emissive: "#ffc27a", emissiveIntensity: 0 }),
    [],
  );
  useFrame(() => {
    pane.emissiveIntensity = dusk(clock.time / 3600) * 0.8;
  });
  return (
    <group>
      <mesh geometry={g.stone} material={outdoorPaint("#cdc6ba", 0.85)} castShadow receiveShadow />
      <mesh geometry={g.light} material={pane} />
      {at.map((x, i) => (
        <group key={x} position={[x, 0, 0.03]}>
          <mesh
            geometry={g.leaf}
            material={outdoorPaint(DOOR_COLORS[i % DOOR_COLORS.length]!, 0.4)}
            castShadow
            receiveShadow
          />
          <mesh geometry={g.brass} material={outdoorPaint("#b99a5b", 0.28, 1)} />
        </group>
      ))}
    </group>
  );
}

function Pipes({ at, top }: { at: number[]; top: number }) {
  const g = useRelease(
    useMemo(
      () =>
        fuse(
          at.flatMap((x): Piece[] => [
            [new THREE.CylinderGeometry(0.048, 0.048, top - 0.3, 12), x, (top - 0.3) / 2 + 0.1, 0.1],
            [box(0.26, 0.24, 0.2, 0.02), x, top - 0.32, 0.12],
            ...[0.7, 2.6, 4.6, 6.6].map((y): Piece => [box(0.15, 0.06, 0.14, 0.01), x, y, 0.08]),
            [new THREE.CylinderGeometry(0.052, 0.052, 0.24, 12).rotateX(0.9), x, 0.1, 0.18],
          ]),
        ),
      [at, top],
    ),
  );
  return <mesh geometry={g} material={outdoorPaint("#262b2d", 0.5, 0.2)} castShadow />;
}

/** The street lamps' evening light: a glowing mantle and a soft pool on the pavement. */
function Lanterns({ at }: { at: number[] }) {
  const m = useMemo(
    () => ({
      bulb: new THREE.MeshStandardMaterial({
        color: "#f5ead6",
        emissive: "#ffc987",
        emissiveIntensity: 0,
        roughness: 0.6,
      }),
      pool: new THREE.MeshBasicMaterial({
        map: glow(),
        color: "#ffb86b",
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    }),
    [],
  );
  useFrame(() => {
    const d = dusk(clock.time / 3600);
    m.bulb.emissiveIntensity = d * 3.2;
    m.pool.opacity = d * 0.34;
  });
  return (
    <>
      {at.map((x) => (
        <group key={x} position={[x, 0, 3.05]}>
          <mesh material={m.bulb} position={[0, 3.62, 0]}>
            <sphereGeometry args={[0.075, 14, 10]} />
          </mesh>
          <mesh material={m.pool} position={[0, 0.012, -0.35]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
            <planeGeometry args={[5.4, 4.2]} />
          </mesh>
        </group>
      ))}
    </>
  );
}
