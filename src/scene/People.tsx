"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { DayResult } from "@/engine";
import { clock, moves } from "@/state/clock";
import type { Actor } from "./crowd";
import { figureParts, HEIGHT, J, type PartName } from "./figure";
import { PARK } from "./layout";
import { asIndoor } from "./lighting";
import type { Standing } from "./overlay";
import type { ShopPlan } from "./plan";
import { hides, makeStrollers } from "./traffic";
import { makeCrowd, passer, type Body, type Thought } from "./walk";

interface Props {
  day: DayResult;
  plan: ShopPlan;
  staffCount: number;
  open: { from: number; to: number } | null;
  uniform: string;
  /** Staff have no actor, only their place behind the counter. */
  onPick?: (who: Actor | number, at: [x: number, z: number]) => void;
  thoughts?: { current: Thought[] };
  pickedId?: number | null;
  found?: (at: Standing | null) => void;
  /** The shop people cross over from or to. */
  other?: Parameters<typeof makeCrowd>[4];
}

const MAX = 120;
const TABLE = 0.735;

const GEOMETRY = { current: null as ReturnType<typeof figureParts> | null };
/** Every shop draws the same shapes, so they are made once. */
const shapes = () => (GEOMETRY.current ??= figureParts());

const CLOTH = 0.88,
  SKIN_ROUGH = 0.58;
const ROUGHNESS: Record<PartName, number> = {
  torso: CLOTH,
  jacket: 0.8,
  apron: 0.9,
  skirt: 0.9,
  head: SKIN_ROUGH,
  eyes: 0.18,
  hairShort: 0.62,
  hairParted: 0.5,
  hairCurly: 0.75,
  hairBob: 0.46,
  hairLong: 0.46,
  hairBun: 0.5,
  scarf: 0.85,
  upperArm: 0.85,
  foreArm: 0.82,
  hand: SKIN_ROUGH,
  thigh: CLOTH,
  shin: CLOTH,
  shoe: 0.5,
  bag: 0.55,
  parcel: 0.85,
  phone: 0.2,
  cup: 0.25,
};
const PARTS = Object.keys(ROUGHNESS) as PartName[];
/** Open shells show their inside. */
const TWO_SIDED = new Set<PartName>(["skirt", "apron", "jacket", "hairBob", "hairLong", "scarf"]);
const PER_PERSON = new Set<PartName>(["upperArm", "foreArm", "hand", "thigh", "shin", "shoe"]);

const M = () => new THREE.Matrix4();
const root = M(),
  tmp = M(),
  a = M(),
  b = M(),
  spine = M();
const color = new THREE.Color();
const turn = (m: THREE.Matrix4, x: number, y: number, z: number, rx: number, rz = 0) => {
  tmp.makeRotationFromEuler(new THREE.Euler(rx, 0, rz));
  tmp.setPosition(x, y, z);
  return m.multiply(tmp);
};
export function People({ day, plan, staffCount, open, uniform, onPick, thoughts, pickedId, found, other }: Props) {
  // A shop that closes takes its thought bubbles with it.
  useEffect(
    () => () => {
      if (thoughts) thoughts.current = [];
    },
    [thoughts],
  );
  const crowd = useMemo(() => makeCrowd(day, plan, staffCount, open, other), [day, plan, staffCount, open, other]);
  const meshes = useRef<Partial<Record<PartName, THREE.InstancedMesh>>>({});
  const order = useRef<(Body | null)[]>([]);
  const ring = useRef<THREE.Group>(null);

  useFrame((_, rawDelta) => {
    const { bodies, thoughts: bubbles } = crowd.step(rawDelta, clock);
    const target = pickedId == null ? null : crowd.find(pickedId);
    if (ring.current) {
      ring.current.visible = Boolean(target);
      if (target) {
        ring.current.position.set(target.x, 0.015, target.z);
        // The pin stays over their head, also when they sit down.
        ring.current.children[1]?.position.setY(
          target.look.scale * (HEIGHT + 0.3) - target.sit * (J.hip - 0.05 - target.seatHeight),
        );
      }
    }
    found?.(target && pickedId != null ? { id: pickedId, x: target.x, z: target.z } : null);
    if (thoughts) thoughts.current = bubbles;
    order.current = bodies.slice(0, MAX);
    draw(meshes.current, order.current, uniform, performance.now() / 1000, plan.style.service !== "chairs");
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || !onPick) return;
    const body = order.current[(e.object.userData as { who: number[] }).who[e.instanceId] ?? -1];
    if (body) {
      e.stopPropagation();
      onPick(body.actor ?? body.post, [body.x, body.z]);
    }
  };

  return (
    <group
      onClick={pick}
      onPointerOver={() => onPick && (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <group ref={ring} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.33, 0.41, 40]} />
          <meshBasicMaterial color="#f0a722" toneMapped={false} />
        </mesh>
        <mesh rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.09, 0.17, 20]} />
          <meshBasicMaterial color="#f0a722" toneMapped={false} />
        </mesh>
      </group>
      <Figures meshes={meshes} max={MAX} indoor />
    </group>
  );
}

/** The shapes people are made of, ready to be placed by `draw`. */
function Figures({
  meshes,
  max,
  indoor = false,
}: {
  meshes: { current: Partial<Record<PartName, THREE.InstancedMesh>> };
  max: number;
  indoor?: boolean;
}) {
  const geometry = shapes();
  return PARTS.map((name) => (
    <instancedMesh
      key={name}
      args={[geometry[name], undefined, max * (PER_PERSON.has(name) ? 2 : 1)]}
      castShadow={indoor && name !== "eyes"}
      receiveShadow={indoor}
      frustumCulled={false}
      userData={{ who: [] }}
      ref={(m) => {
        if (m) meshes.current[name] = m;
      }}
    >
      <meshStandardMaterial
        ref={(m) => {
          if (m && indoor) asIndoor(m, 1.5);
        }}
        vertexColors
        roughness={ROUGHNESS[name]}
        side={TWO_SIDED.has(name) ? THREE.DoubleSide : THREE.FrontSide}
      />
    </instancedMesh>
  ));
}

const STROLLERS = 20;
/** People on the far pavement and in the park. They belong to the town, not to the simulation, so nobody can choose them. */
export function Passers() {
  const meshes = useRef<Partial<Record<PartName, THREE.InstancedMesh>>>({});
  const shade = useRef<THREE.InstancedMesh>(null);
  const town = useMemo(() => makeStrollers(), []);
  const bodies = useMemo(() => new Map<number, Body>(), []);
  useFrame(({ camera }, delta) => {
    const list = town.step(moves() ? Math.min(delta, 0.1) : 0, clock.time / 3600);
    const here: Body[] = [];
    for (const s of list) {
      if (hides(camera.position, s, 0.3, 1.75)) continue;
      let body = bodies.get(s.seed);
      if (!body) {
        if (bodies.size > 60) bodies.clear();
        bodies.set(s.seed, (body = passer(s.seed)));
      }
      body.x = s.x;
      body.z = s.z;
      body.yaw = s.yaw;
      body.speed = moves() ? s.speed : 0;
      body.stride = (s.walked / 0.72) * Math.PI;
      body.sit = s.bench ? 1 : 0;
      here.push(body);
    }
    draw(meshes.current, here, "", performance.now() / 1000, false);
    const m = shade.current;
    if (!m) return;
    m.count = here.length;
    here.forEach((p, i) => m.setMatrixAt(i, tmp.makeTranslation(p.x, p.z > PARK.front ? 0.05 : 0.012, p.z)));
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <Figures meshes={meshes} max={STROLLERS} />
      <instancedMesh ref={shade} args={[undefined, undefined, STROLLERS]} frustumCulled={false} renderOrder={1}>
        <circleGeometry args={[0.36, 20]} onUpdate={(g) => g.rotateX(-Math.PI / 2)} />
        <meshBasicMaterial color="#000" transparent opacity={0.28} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

const size = new THREE.Vector3();
/** Places every visible part. Parts a person does not have are never sent to the graphics card. */
function draw(
  meshes: Partial<Record<PartName, THREE.InstancedMesh>>,
  bodies: (Body | null)[],
  uniform: string,
  now: number,
  takesAway: boolean,
) {
  for (const name of PARTS) {
    const m = meshes[name];
    if (m) {
      m.count = 0;
      (m.userData as { who: number[] }).who.length = 0;
    }
  }
  let who = 0;
  const put = (name: PartName, matrix: THREE.Matrix4, tint = "#ffffff") => {
    const m = meshes[name];
    if (!m) return;
    m.setMatrixAt(m.count, matrix);
    m.setColorAt(m.count, color.set(tint));
    (m.userData as { who: number[] }).who[m.count] = who;
    m.count++;
  };
  for (who = 0; who < bodies.length; who++) {
    const p = bodies[who];
    if (!p) continue;
    const l = p.look,
      s = l.scale,
      staff = p.actor === null && p.post >= 0;
    const move = Math.min(1, p.speed / 1.1) * (1 - p.sit);
    const still = 1 - move;
    const swing = Math.sin(p.stride) * 0.5 * move;
    const breathe = Math.sin(now * 1.5 + p.key) * 0.004;
    const shift = Math.sin(now * 0.35 + p.key * 1.7) * still * (1 - p.sit);
    const sitDrop = p.sit * (J.hip - 0.05 - p.seatHeight / s);
    const bob = Math.abs(Math.cos(p.stride)) * 0.022 * move;
    const onPhone = l.phone && !staff && p.phase === "queueing" ? still * (1 - p.sit) : 0;
    const carries = takesAway && p.phase === "leaving" && Boolean(p.actor?.visit.bought) && !p.actor?.seat;

    root.makeRotationY(p.yaw);
    root.setPosition(p.x, 0, p.z);
    root.scale(size.set(s, s, s));
    const hipY = J.hip - sitDrop + bob;

    // Standing people rest their weight on one leg and then the other.
    spine.copy(root);
    turn(spine, shift * 0.012, hipY, 0, 0.05 * move + p.work * 0.1 + p.sit * 0.06, shift * 0.022);
    b.copy(spine);
    b.scale(size.set(l.broad, 1 + breathe, l.broad * 0.3 + 0.7));
    put("torso", b, l.top);
    if (staff) put("apron", b, uniform);
    else if (l.jacket) put("jacket", b, l.jacket);
    if (l.skirt && p.sit < 0.5) put("skirt", b, l.legs);

    const nod = -0.04 * move + p.work * 0.2 + onPhone * 0.34 + Math.sin(now * 0.6 + p.key) * 0.02;
    tmp.makeRotationY(Math.sin(now * 0.23 + p.key * 2.3) * 0.3 * still * (1 - onPhone) * (1 - p.work));
    b.copy(spine);
    b.multiply(tmp);
    turn(b, 0, J.neck - J.hip, 0.004, nod);
    put("head", b, l.skin);
    put("eyes", b);
    put(l.hairStyle, b, l.hair);

    const sleeve = l.jacket && !staff ? l.jacket : l.top;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const armSwing = swing * side * 0.85;
      const phoneArm = k === 1 ? onPhone : 0;
      const reach = p.work * (0.75 + Math.sin(now * 5 + k * 2.4) * 0.14) + p.sit * 0.5 + phoneArm * 0.42;
      a.copy(spine);
      turn(a, side * J.shoulderX * l.broad, J.shoulder - J.hip, 0, armSwing - reach, side * (0.1 - phoneArm * 0.28));
      put("upperArm", a, sleeve);
      turn(
        a,
        0,
        -J.elbow,
        0,
        -0.16 - Math.max(0, -armSwing) * 0.5 - p.work * 0.75 - p.sit * 0.95 - phoneArm * 1.45,
        -side * (p.sit * 0.2 + p.work * 0.15),
      );
      put("foreArm", a, l.sleeves || (l.jacket && !staff) ? sleeve : l.skin);
      turn(a, 0, -0.24, 0, 0);
      put("hand", a, l.skin);
      if (k === 1 && l.bag && !staff && p.sit < 0.3 && onPhone < 0.3) put("bag", a, "#6b4630");
      if (k === 0 && carries) put("parcel", a, "#b98d5c");
      if (phoneArm > 0.4) {
        turn(a, 0, -0.07, 0.026, 0.12);
        put("phone", a);
      }

      const leg = swing * side;
      const bent = p.sit * 1.5;
      const rest = still * (1 - p.sit) * Math.max(0, shift * side) * 0.16;
      a.copy(root);
      turn(a, side * J.hipX + shift * 0.012, hipY - 0.02, 0, -leg - bent - rest, side * 0.03);
      put("thigh", a, l.skirt && p.sit < 0.5 ? l.skin : l.legs);
      const knee = Math.max(0, Math.sin(p.stride + (side > 0 ? 0.9 : 0.9 + Math.PI))) * 0.75 * move;
      turn(a, 0, -(J.hip - J.knee) + 0.02, 0, knee + bent + rest * 1.7);
      // Bare legs sit just inside the hem, so the two never flicker through each other.
      b.copy(a);
      if (l.skirt) {
        turn(b, 0, -0.035, -0.004 * p.sit, 0);
        b.scale(size.set(0.86, 1, 0.86));
      }
      put("shin", b, l.skirt ? l.skin : l.legs);
      turn(a, 0, -(J.knee - 0.075), 0, -knee * 0.25 + leg * 0.3 - rest * 0.7);
      put("shoe", a, l.shoes);
    }
    // Seated customers have what they bought in front of them.
    if (p.sit > 0.9 && p.phase === "staying") {
      a.makeRotationY(p.yaw + 0.6);
      a.setPosition(
        p.x + Math.sin(p.yaw) * 0.42 + Math.cos(p.yaw) * 0.12,
        TABLE,
        p.z + Math.cos(p.yaw) * 0.42 - Math.sin(p.yaw) * 0.12,
      );
      put("cup", a);
    }
  }
  for (const name of PARTS) {
    const m = meshes[name];
    if (!m) continue;
    m.visible = m.count > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.boundingSphere = null;
  }
}
