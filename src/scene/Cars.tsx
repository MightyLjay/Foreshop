"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clock, dusk, moves } from "@/state/clock";
import { planCars } from "./layout";
import { box, drawTexture, fuse, useRelease, type Piece } from "./materials";
import { hides, makeTraffic, type Driving, type Vehicle } from "./traffic";
import { dissolving } from "./Trees";

/** Height of the road surface. */
const ROAD = -0.14;

/** Outline seen from the side, given some width and soft edges. */
function slab(points: [number, number][], width: number, bevel: number) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  }).translate(0, 0, -(width - bevel * 2) / 2);
}
/** A rectangle of it. */
const plate = (x0: number, x1: number, y0: number, y1: number, width: number, bevel: number): Piece => [
  slab(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    width,
    bevel,
  ),
  0,
  0,
  0,
];

interface Parts {
  /** Painted in the vehicle's own colour. */
  body: THREE.BufferGeometry;
  /** Glass, tyres and bumpers. */
  dark: THREE.BufferGeometry;
  /** Hubs and bright trim. */
  light: THREE.BufferGeometry;
  /** Lamps at both ends, which shine after dark. */
  front: THREE.BufferGeometry;
  rear: THREE.BufferGeometry;
  /** The soft shade underneath. */
  flat: THREE.BufferGeometry;
}

/** Every vehicle points to the right, along x, and stands on y = 0. */
function makeParts(kind: Vehicle): Parts {
  const wheels = (at: number[], half: number, r: number) => ({
    tyres: at.flatMap((x) =>
      [-half, half].map((z): Piece => [new THREE.CylinderGeometry(r, r, 0.2, 14).rotateX(Math.PI / 2), x, r, z]),
    ),
    hubs: at.flatMap((x) =>
      [-half, half].map((z): Piece => [
        new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.22, 10).rotateX(Math.PI / 2),
        x,
        r,
        z,
      ]),
    ),
  });
  const lamps = (x: number, y: number, half: number, tall: number) =>
    fuse([-half, half].map((z): Piece => [box(0.06, tall, 0.3), x, y, z]));
  const flat = (long: number, wide: number) =>
    new THREE.PlaneGeometry(long, wide).rotateX(-Math.PI / 2).translate(0, 0.03, 0);

  if (kind === "van") {
    const w = wheels([-1.5, 1.5], 0.82, 0.35);
    return {
      body: fuse([
        [
          slab(
            [
              [-2.3, 0.36],
              [2.3, 0.36],
              [2.34, 0.78],
              [2.16, 1.06],
              [1.3, 1.14],
              [0.72, 2.0],
              [0.5, 2.1],
              [-2.26, 2.1],
              [-2.32, 1.9],
            ],
            1.86,
            0.09,
          ),
          0,
          0,
          0,
        ],
      ]),
      dark: fuse([
        // The side windows sit just outside the body, and the windscreen just in front of it.
        [
          slab(
            [
              [0.1, 1.18],
              [1.14, 1.18],
              [0.64, 1.88],
              [0.1, 1.88],
            ],
            1.9,
            0.02,
          ),
          0,
          0,
          0,
        ],
        [
          slab(
            [
              [1.0, 1.2],
              [1.4, 1.2],
              [0.86, 1.98],
              [0.6, 1.98],
            ],
            1.56,
            0.04,
          ),
          0,
          0,
          0,
        ],
        plate(-2.38, 2.4, 0.3, 0.44, 1.88, 0.05),
        ...w.tyres,
      ]),
      light: fuse(w.hubs),
      front: lamps(2.44, 0.76, 0.7, 0.16),
      rear: lamps(-2.42, 1.0, 0.82, 0.34),
      flat: flat(5.9, 2.9),
    };
  }
  const w = wheels([-1.25, 1.28], 0.74, 0.32);
  return {
    body: fuse([
      [
        slab(
          [
            [-1.98, 0.34],
            [1.98, 0.34],
            [2.0, 0.66],
            [1.82, 0.78],
            [0.95, 0.86],
            [-1.5, 0.88],
            [-1.94, 0.82],
          ],
          1.7,
          0.1,
        ),
        0,
        0,
        0,
      ],
      [
        slab(
          [
            [-0.94, 1.36],
            [0.1, 1.36],
            [0.04, 1.4],
            [-0.9, 1.4],
          ],
          1.28,
          0.05,
        ),
        0,
        0,
        0,
      ],
    ]),
    dark: fuse([
      [
        slab(
          [
            [-1.46, 0.84],
            [0.92, 0.84],
            [0.2, 1.34],
            [-1.02, 1.34],
          ],
          1.44,
          0.07,
        ),
        0,
        0,
        0,
      ],
      ...w.tyres,
      plate(-2.02, 2.02, 0.3, 0.4, 1.72, 0.06),
    ]),
    light: fuse(w.hubs),
    front: lamps(2.08, 0.66, 0.62, 0.13),
    rear: lamps(-2.07, 0.68, 0.62, 0.13),
    flat: flat(5.4, 2.7),
  };
}

function useLooks() {
  return useRelease(
    useMemo(() => {
      const soft = drawTexture(64, 64, (c) => {
        for (let i = 0; i < 8; i++) {
          c.fillStyle = "rgba(0,0,0,.14)";
          c.fillRect(4 + i * 1.6, 6 + i * 2, 56 - i * 3.2, 52 - i * 4);
        }
      });
      const paint = (p: THREE.MeshStandardMaterialParameters) => dissolving(new THREE.MeshStandardMaterial(p));
      return {
        soft,
        body: paint({ roughness: 0.28, metalness: 0.35 }),
        dark: paint({ color: "#14181b", roughness: 0.2, metalness: 0.2 }),
        light: paint({ color: "#c9cdd0", roughness: 0.35, metalness: 0.6 }),
        front: paint({ color: "#c9cdd0", roughness: 0.3, emissive: "#ffe2b0", emissiveIntensity: 0 }),
        rear: paint({ color: "#7d1f1a", roughness: 0.3, emissive: "#ff2a18", emissiveIntensity: 0 }),
        flat: dissolving(
          new THREE.MeshBasicMaterial({ map: soft, color: "#000", transparent: true, depthWrite: false }),
        ),
      };
    }, []),
  );
}
const PARTS = ["body", "dark", "light", "front", "rear", "flat"] as const;

const o = new THREE.Object3D(),
  paint = new THREE.Color();
/** Puts each car in its place. `show` is 1 for a whole car and 0 for one that has stepped aside. */
function place(group: THREE.Group, list: (Pick<Driving, "x" | "z" | "turn" | "color"> & { show?: number })[]) {
  const shown = (group.children[0] as THREE.InstancedMesh).geometry.getAttribute("aShow");
  list.forEach((car, i) => shown.setX(i, car.show ?? 1));
  shown.needsUpdate = true;
  group.children.forEach((child, part) => {
    const mesh = child as THREE.InstancedMesh;
    mesh.count = list.length;
    mesh.visible = list.length > 0;
    list.forEach((car, i) => {
      o.position.set(car.x, ROAD, car.z);
      o.rotation.set(0, car.turn, 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (part === 0) mesh.setColorAt(i, paint.set(car.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
}

function Fleet({
  kind,
  max,
  look,
  hold,
}: {
  kind: Vehicle;
  max: number;
  look: ReturnType<typeof useLooks>;
  hold: (g: THREE.Group | null) => void;
}) {
  const parts = useRelease(
    useMemo(() => {
      const made = makeParts(kind),
        show = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(1), 1).setUsage(THREE.DynamicDrawUsage);
      for (const name of PARTS) made[name].setAttribute("aShow", show);
      return made;
    }, [kind, max]),
  );
  return (
    <group ref={hold}>
      {PARTS.map((name) => (
        <instancedMesh
          key={name}
          args={[parts[name], look[name], max]}
          frustumCulled={false}
          renderOrder={name === "flat" ? 1 : 0}
        />
      ))}
    </group>
  );
}

/** Cars standing along the kerb, which never change. */
export function Parked() {
  const look = useLooks();
  const cars = useMemo(() => planCars(), []);
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    if (group.current) place(group.current, cars);
  }, [cars]);
  return (
    <Fleet
      kind="car"
      max={cars.length}
      look={look}
      hold={(g) => {
        group.current = g;
      }}
    />
  );
}

const MOST: Record<Vehicle, number> = { car: 24, van: 12 };
const TALL: Record<Vehicle, number> = { car: 1.3, van: 2 };
const KINDS = Object.keys(MOST) as Vehicle[];

/** Cars and vans on the main road. They stop when the day is paused, and dissolve while they would hide the shops. */
export function Traffic() {
  const look = useLooks();
  const traffic = useMemo(() => makeTraffic(), []);
  const groups = useRef<Partial<Record<Vehicle, THREE.Group | null>>>({});
  const shown = useMemo(() => new Map<number, number>(), []);
  useFrame(({ camera }, delta) => {
    const hour = clock.time / 3600,
      list = traffic.step(moves() ? Math.min(delta, 0.1) : 0, hour),
      dark = dusk(hour);
    look.front.emissiveIntensity = dark * 3;
    look.rear.emissiveIntensity = dark * 1.6;
    const cars = list.map((v) => {
      const want = hides(camera.position, v, 2.3, TALL[v.kind]) ? 0 : 1,
        was = shown.get(v.id) ?? want,
        show = was + Math.max(-delta * 3, Math.min(delta * 3, want - was));
      shown.set(v.id, show);
      return { ...v, show };
    });
    if (shown.size > 200) shown.clear();
    for (const kind of KINDS) {
      const g = groups.current[kind];
      if (g)
        place(
          g,
          cars.filter((v) => v.kind === kind && v.show > 0),
        );
    }
  });
  return (
    <>
      {KINDS.map((kind) => (
        <Fleet
          key={kind}
          kind={kind}
          max={MOST[kind]}
          look={look}
          hold={(g) => {
            groups.current[kind] = g;
          }}
        />
      ))}
    </>
  );
}
