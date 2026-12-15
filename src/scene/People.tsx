"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { DayResult } from "@/engine";
import { hash } from "@/engine/random";
import { clock } from "@/state/clock";
import { castActors, goalAt, route, THOUGHTS, waiting, type Actor, type Goal } from "./crowd";
import { figureParts, HEIGHT, J, lookFor, type Look, type PartName } from "./figure";
import { asIndoor } from "./lighting";
import type { Standing } from "./overlay";
import type { ShopPlan, Vec2 } from "./plan";

export interface Thought { id: number; text: string; x: number; y: number; z: number }
interface Props {
  day: DayResult; plan: ShopPlan; staffCount: number; open: { from: number; to: number } | null; uniform: string;
  /** Staff have no actor, only their place behind the counter. */
  onPick?: (who: Actor | number, at: [x: number, z: number]) => void; thoughts?: { current: Thought[] }; pickedId?: number | null; found?: (at: Standing | null) => void;
}

const MAX = 120;
const TABLE = 0.735;

interface Body {
  key: number; look: Look; x: number; z: number; yaw: number; path: Vec2[]; phase: Goal["phase"]; goalKey: string;
  stride: number; sit: number; seatHeight: number; speed: number; work: number; seen: boolean; actor: Actor | null; face: number; post: number;
}

const GEOMETRY = { current: null as ReturnType<typeof figureParts> | null };
/** Both shops draw the same shapes, so they are made once. */
const shapes = () => (GEOMETRY.current ??= figureParts());

const CLOTH = 0.88, SKIN_ROUGH = 0.58;
const ROUGHNESS: Record<PartName, number> = {
  torso: CLOTH, jacket: 0.8, apron: 0.9, skirt: 0.9, head: SKIN_ROUGH, eyes: 0.18, hairShort: 0.62, hairParted: 0.5, hairCurly: 0.75, hairBob: 0.46, hairLong: 0.46, hairBun: 0.5,
  scarf: 0.85, upperArm: 0.85, foreArm: 0.82, hand: SKIN_ROUGH, thigh: CLOTH, shin: CLOTH, shoe: 0.5, bag: 0.55, parcel: 0.85, phone: 0.2, cup: 0.25,
};
const PARTS = Object.keys(ROUGHNESS) as PartName[];
/** Open shells show their inside. */
const TWO_SIDED = new Set<PartName>(["skirt", "apron", "jacket", "hairBob", "hairLong", "scarf"]);
const PER_PERSON = new Set<PartName>(["upperArm", "foreArm", "hand", "thigh", "shin", "shoe"]);

const M = () => new THREE.Matrix4();
const root = M(), tmp = M(), a = M(), b = M(), spine = M();
const color = new THREE.Color();
const turn = (m: THREE.Matrix4, x: number, y: number, z: number, rx: number, rz = 0) => {
  tmp.makeRotationFromEuler(new THREE.Euler(rx, 0, rz));
  tmp.setPosition(x, y, z);
  return m.multiply(tmp);
};
const angle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function People({ day, plan, staffCount, open, uniform, onPick, thoughts, pickedId, found }: Props) {
  // A shop that closes takes its thought bubbles with it.
  useEffect(() => () => { if (thoughts) thoughts.current = []; }, [thoughts]);
  const actors = useMemo(() => castActors(day, plan), [day, plan]);
  const geometry = shapes();
  const meshes = useRef<Partial<Record<PartName, THREE.InstancedMesh>>>({});
  const bodies = useRef(new Map<number, Body>());
  const order = useRef<(Body | null)[]>([]);
  const lastTime = useRef(-1);
  const lastCut = useRef(clock.cuts);
  const ring = useRef<THREE.Group>(null);

  useEffect(() => { bodies.current.clear(); lastTime.current = -1; }, [actors]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.time;
    const rate = Math.max(1, clock.rate);
    // A jump in time means people should already be in place, not run there.
    const jumped = lastTime.current < 0 || lastCut.current !== clock.cuts || Math.abs(t - lastTime.current) > Math.max(240, rate * 0.5);
    lastTime.current = t;
    lastCut.current = clock.cuts;

    const line = waiting(actors, t);
    const here: Body[] = [];
    const bubbles: Thought[] = [];

    for (const actor of actors) {
      const v = actor.visit;
      if (t < v.arrive - 12 * rate || t > Math.max(v.leave, v.serveStart) + 16 * rate) { bodies.current.delete(v.customer.id); continue; }
      const goal = goalAt(actor, t, rate, plan, line.get(v.customer.id) ?? line.size);
      let body = bodies.current.get(v.customer.id);
      if (goal.phase === "away" || (goal.phase === "leaving" && (!body || jumped))) { if (!body || jumped) { bodies.current.delete(v.customer.id); continue; } }
      if (!body) {
        const start: Vec2 = jumped ? goal.spot.at : [plan.width * 0.75 * actor.side + plan.doorX * 0.2, 1.4 + (v.customer.id % 5) * 0.22];
        body = makeBody(v.customer.seed, start, goal, actor);
        bodies.current.set(v.customer.id, body);
      }
      steer(body, goal, dt, rate, plan, jumped);
      if (goal.phase === "leaving" && body.path.length === 0) { bodies.current.delete(v.customer.id); continue; }
      if (goal.phase === "deciding" && v.reason && bubbles.length < 5) {
        bubbles.push({ id: v.customer.id, text: THOUGHTS[v.reason], x: body.x, y: 2.02 * body.look.scale, z: body.z });
      }
      here.push(body);
    }

    const onShift = open !== null && t >= open.from * 3600 - 900 && t <= open.to * 3600 + 900;
    if (onShift) {
      for (let s = 0; s < Math.min(staffCount, plan.stations.length); s++) {
        const id = -1 - s;
        const station = plan.stations[s];
        if (!station) continue;
        const busy = actors.some((x) => x.visit.server === s && x.visit.serveStart <= t && t < x.visit.serveEnd);
        let body = bodies.current.get(id);
        if (!body) {
          body = makeBody(hash(s * 31 + 7, 81), station.staff.at, { phase: "served", spot: station.staff }, null);
          body.look = { ...body.look, top: "#e9e6df", legs: "#26282c", skirt: false, bag: false };
          body.post = s;
          bodies.current.set(id, body);
        }
        const sway = busy ? Math.sin(t / 22 + s) * 0.22 : 0;
        const along = Math.abs(Math.sin(station.staff.face)) > 0.5;
        const spot = { ...station.staff, at: [station.staff.at[0] + (along ? 0 : sway), station.staff.at[1] + (along ? sway : 0)] as Vec2 };
        steer(body, { phase: "served", spot }, dt, 1, plan, jumped);
        body.work += ((busy ? 1 : 0) - body.work) * Math.min(1, dt * 5);
        here.push(body);
      }
    } else for (let s = 0; s < 12; s++) bodies.current.delete(-1 - s);

    // Keep standing people at arm's length, so nobody is ever inside anybody else.
    for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) {
      const m = here[i]!, n = here[j]!;
      if (m.sit > 0.3 || n.sit > 0.3 || !m.actor || !n.actor) continue;
      const dx = n.x - m.x, dz = n.z - m.z, d = Math.hypot(dx, dz);
      if (d >= 0.5) continue;
      const push = (0.5 - d) * 0.5 * (jumped ? 1 : Math.min(1, dt * 5));
      const [ux, uz] = d > 0.01 ? [dx / d, dz / d] : [1, 0];
      m.x -= ux * push; m.z -= uz * push * 0.4; n.x += ux * push; n.z += uz * push * 0.4;
    }

    const target = pickedId == null ? null : bodies.current.get(pickedId);
    if (ring.current) {
      ring.current.visible = Boolean(target);
      if (target) {
        ring.current.position.set(target.x, 0.015, target.z);
        // The pin stays over their head, also when they sit down.
        ring.current.children[1]?.position.setY(target.look.scale * (HEIGHT + 0.3) - target.sit * (J.hip - 0.05 - target.seatHeight));
      }
    }
    found?.(target && pickedId != null ? { id: pickedId, x: target.x, z: target.z } : null);
    if (thoughts) thoughts.current = bubbles;
    order.current = here.slice(0, MAX);
    draw(meshes.current, order.current, uniform, performance.now() / 1000, plan.style.service !== "chairs");
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || !onPick) return;
    const body = order.current[(e.object.userData as { who: number[] }).who[e.instanceId] ?? -1];
    if (body) { e.stopPropagation(); onPick(body.actor ?? body.post, [body.x, body.z]); }
  };

  return (
    <group onClick={pick} onPointerOver={() => onPick && (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")}>
      <group ref={ring} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.33, 0.41, 40]} /><meshBasicMaterial color="#f0a722" toneMapped={false} /></mesh>
        <mesh rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.09, 0.17, 20]} /><meshBasicMaterial color="#f0a722" toneMapped={false} /></mesh>
      </group>
      {PARTS.map((name) => (
        <instancedMesh
          key={name} args={[geometry[name], undefined, MAX * (PER_PERSON.has(name) ? 2 : 1)]} castShadow={name !== "eyes"} receiveShadow frustumCulled={false} userData={{ who: [] }}
          ref={(m) => { if (m) meshes.current[name] = m; }}
        >
          <meshStandardMaterial ref={(m) => { if (m) asIndoor(m, 1.5); }} vertexColors roughness={ROUGHNESS[name]} side={TWO_SIDED.has(name) ? THREE.DoubleSide : THREE.FrontSide} />
        </instancedMesh>
      ))}
    </group>
  );
}

function makeBody(seed: number, at: Vec2, goal: Goal, actor: Actor | null): Body {
  return {
    key: seed, look: lookFor(hash(seed, 3)), x: at[0], z: at[1], yaw: goal.spot.face, path: [], phase: goal.phase, goalKey: "",
    stride: (seed % 100) / 16, sit: 0, seatHeight: 0.46, speed: 0, work: 0, seen: true, actor, face: goal.spot.face, post: 0,
  };
}

function steer(body: Body, goal: Goal, dt: number, rate: number, plan: ShopPlan, jumped: boolean) {
  const key = `${goal.phase}:${goal.spot.at[0].toFixed(2)},${goal.spot.at[1].toFixed(2)}`;
  if (key !== body.goalKey) {
    body.goalKey = key;
    body.path = jumped ? [] : route([body.x, body.z], goal.spot, goal.phase, plan);
    if (jumped) { body.x = goal.spot.at[0]; body.z = goal.spot.at[1]; body.yaw = goal.spot.face; }
    body.phase = goal.phase;
  }
  // Stand up before walking off.
  const walking = body.path.length > 0;
  if (walking && body.sit > 0.15) {
    body.sit = Math.max(0, body.sit - dt * 4);
    return;
  }
  const top = Math.min(9, 1.75 + Math.sqrt(rate) * 0.16);
  let budget = top * dt;
  let moved = 0;
  while (body.path.length && budget > 0) {
    const next = body.path[0]!;
    const dx = next[0] - body.x, dz = next[1] - body.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.02) body.face = Math.atan2(dx, dz);
    const step = Math.min(d, budget);
    if (d > 0) { body.x += (dx / d) * step; body.z += (dz / d) * step; }
    budget -= step; moved += step;
    if (d - step < 0.015) body.path.shift(); else break;
  }
  body.speed += ((dt > 0 ? moved / dt : 0) - body.speed) * Math.min(1, dt * 12);
  body.stride += (moved / 0.72) * Math.PI;
  const face = body.path.length ? body.face : goal.spot.face;
  body.yaw += angle(body.yaw, face) * Math.min(1, dt * 9);
  const sit = !body.path.length && goal.spot.sit ? 1 : 0;
  body.seatHeight = goal.spot.seatHeight ?? body.seatHeight;
  body.sit = jumped ? sit : body.sit + (sit - body.sit) * Math.min(1, dt * 5);
}

const size = new THREE.Vector3();
/** Places every visible part. Parts a person does not have are never sent to the graphics card. */
function draw(meshes: Partial<Record<PartName, THREE.InstancedMesh>>, bodies: (Body | null)[], uniform: string, now: number, takesAway: boolean) {
  for (const name of PARTS) { const m = meshes[name]; if (m) { m.count = 0; (m.userData as { who: number[] }).who.length = 0; } }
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
    const l = p.look, s = l.scale, staff = p.actor === null;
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
    spine.copy(root); turn(spine, shift * 0.012, hipY, 0, 0.05 * move + p.work * 0.1 + p.sit * 0.06, shift * 0.022);
    b.copy(spine); b.scale(size.set(l.broad, 1 + breathe, l.broad * 0.3 + 0.7));
    put("torso", b, l.top);
    if (staff) put("apron", b, uniform);
    else if (l.jacket) put("jacket", b, l.jacket);
    if (l.skirt && p.sit < 0.5) put("skirt", b, l.legs);

    const nod = -0.04 * move + p.work * 0.2 + onPhone * 0.34 + Math.sin(now * 0.6 + p.key) * 0.02;
    tmp.makeRotationY(Math.sin(now * 0.23 + p.key * 2.3) * 0.3 * still * (1 - onPhone) * (1 - p.work));
    b.copy(spine); b.multiply(tmp); turn(b, 0, J.neck - J.hip, 0.004, nod);
    put("head", b, l.skin); put("eyes", b); put(l.hairStyle, b, l.hair);

    const sleeve = l.jacket && !staff ? l.jacket : l.top;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const armSwing = swing * side * 0.85;
      const phoneArm = k === 1 ? onPhone : 0;
      const reach = p.work * (0.75 + Math.sin(now * 5 + k * 2.4) * 0.14) + p.sit * 0.5 + phoneArm * 0.42;
      a.copy(spine); turn(a, side * J.shoulderX * l.broad, J.shoulder - J.hip, 0, armSwing - reach, side * (0.1 - phoneArm * 0.28)); put("upperArm", a, sleeve);
      turn(a, 0, -J.elbow, 0, -0.16 - Math.max(0, -armSwing) * 0.5 - p.work * 0.75 - p.sit * 0.95 - phoneArm * 1.45, -side * (p.sit * 0.2 + p.work * 0.15)); put("foreArm", a, l.sleeves || (l.jacket && !staff) ? sleeve : l.skin);
      turn(a, 0, -0.24, 0, 0); put("hand", a, l.skin);
      if (k === 1 && l.bag && !staff && p.sit < 0.3 && onPhone < 0.3) put("bag", a, "#6b4630");
      if (k === 0 && carries) put("parcel", a, "#b98d5c");
      if (phoneArm > 0.4) { turn(a, 0, -0.07, 0.026, 0.12); put("phone", a); }

      const leg = swing * side;
      const bent = p.sit * 1.5;
      const rest = still * (1 - p.sit) * Math.max(0, shift * side) * 0.16;
      a.copy(root); turn(a, side * J.hipX + shift * 0.012, hipY - 0.02, 0, -leg - bent - rest, side * 0.03); put("thigh", a, l.skirt && p.sit < 0.5 ? l.skin : l.legs);
      const knee = Math.max(0, Math.sin(p.stride + (side > 0 ? 0.9 : 0.9 + Math.PI))) * 0.75 * move;
      turn(a, 0, -(J.hip - J.knee) + 0.02, 0, knee + bent + rest * 1.7);
      // Bare legs sit just inside the hem, so the two never flicker through each other.
      b.copy(a); if (l.skirt) { turn(b, 0, -0.035, -0.004 * p.sit, 0); b.scale(size.set(0.86, 1, 0.86)); }
      put("shin", b, l.skirt ? l.skin : l.legs);
      turn(a, 0, -(J.knee - 0.075), 0, -knee * 0.25 + leg * 0.3 - rest * 0.7); put("shoe", a, l.shoes);
    }
    // Seated customers have what they bought in front of them.
    if (p.sit > 0.9 && p.phase === "staying") {
      a.makeRotationY(p.yaw + 0.6);
      a.setPosition(p.x + Math.sin(p.yaw) * 0.42 + Math.cos(p.yaw) * 0.12, TABLE, p.z + Math.cos(p.yaw) * 0.42 - Math.sin(p.yaw) * 0.12);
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
