"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { DayResult } from "@/engine";
import { hash } from "@/engine/random";
import { clock } from "@/state/clock";
import { castActors, goalAt, route, THOUGHTS, waiting, type Actor, type Goal } from "./crowd";
import { figureParts, J, lookFor, type Look, type PartName } from "./figure";
import { asIndoor } from "./lighting";
import type { ShopPlan, Vec2 } from "./plan";

export interface Thought { id: number; text: string; x: number; y: number; z: number }
interface Props {
  day: DayResult; plan: ShopPlan; staffCount: number; open: { from: number; to: number } | null; uniform: string;
  /** Staff have no actor, only their place behind the counter. */
  onPick?: (who: Actor | number, at: [x: number, z: number]) => void; thoughts?: { current: Thought[] }; pickedId?: number | null;
}

const MAX = 120;

interface Body {
  key: number; look: Look; x: number; z: number; yaw: number; path: Vec2[]; phase: Goal["phase"]; goalKey: string;
  stride: number; sit: number; seatHeight: number; speed: number; work: number; seen: boolean; actor: Actor | null; face: number; post: number;
}

const PARTS: [PartName, 1 | 2, (l: Look) => string, number][] = [
  ["torso", 1, (l) => l.top, 0.85], ["skirt", 1, (l) => l.legs, 0.9], ["apron", 1, () => "#ffffff", 0.9], ["head", 1, (l) => l.skin, 0.55],
  ["hairShort", 1, (l) => l.hair, 0.6], ["hairBob", 1, (l) => l.hair, 0.6], ["hairBun", 1, (l) => l.hair, 0.6],
  ["upperArm", 2, (l) => l.top, 0.85], ["foreArm", 2, (l) => (l.sleeves ? l.top : l.skin), 0.8], ["hand", 2, (l) => l.skin, 0.55],
  ["thigh", 2, (l) => l.legs, 0.88], ["shin", 2, (l) => (l.skirt ? l.skin : l.legs), 0.88], ["shoe", 2, (l) => l.shoes, 0.5], ["bag", 1, () => "#6b4630", 0.65],
];

const M = () => new THREE.Matrix4();
const root = M(), tmp = M(), a = M(), b = M(), hidden = M().makeScale(0, 0, 0);
const color = new THREE.Color();
const turn = (m: THREE.Matrix4, x: number, y: number, z: number, rx: number, rz = 0) => {
  tmp.makeRotationFromEuler(new THREE.Euler(rx, 0, rz));
  tmp.setPosition(x, y, z);
  return m.multiply(tmp);
};
const angle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function People({ day, plan, staffCount, open, uniform, onPick, thoughts, pickedId }: Props) {
  // A shop that closes takes its thought bubbles with it.
  useEffect(() => () => { if (thoughts) thoughts.current = []; }, [thoughts]);
  const actors = useMemo(() => castActors(day, plan), [day, plan]);
  const geometry = useMemo(() => figureParts(), []);
  const meshes = useRef<Partial<Record<PartName, THREE.InstancedMesh>>>({});
  const bodies = useRef(new Map<number, Body>());
  const order = useRef<(Body | null)[]>([]);
  const lastTime = useRef(-1);
  const ring = useRef<THREE.Mesh>(null);

  useEffect(() => () => { for (const g of Object.values(geometry)) g.dispose(); }, [geometry]);
  useEffect(() => { bodies.current.clear(); lastTime.current = -1; }, [actors]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.time;
    const rate = Math.max(1, clock.rate);
    // A jump in time means people should already be in place, not run there.
    const jumped = lastTime.current < 0 || Math.abs(t - lastTime.current) > Math.max(240, rate * 0.5);
    lastTime.current = t;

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
          body = makeBody(hash(s * 31 + 7, 77), station.staff.at, { phase: "served", spot: station.staff }, null);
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
      if (target) ring.current.position.set(target.x, 0.015, target.z);
    }
    if (thoughts) thoughts.current = bubbles;
    order.current = here.slice(0, MAX);
    draw(meshes.current, order.current, uniform, performance.now() / 1000);
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || !onPick) return;
    const paired = (e.object.userData as { per?: number }).per ?? 1;
    const body = order.current[Math.floor(e.instanceId / paired)];
    if (body) { e.stopPropagation(); onPick(body.actor ?? body.post, [body.x, body.z]); }
  };

  return (
    <group onClick={pick} onPointerOver={() => onPick && (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} visible={false}><ringGeometry args={[0.33, 0.41, 40]} /><meshBasicMaterial color="#f0a722" toneMapped={false} /></mesh>
      {PARTS.map(([name, per, , roughness]) => (
        <instancedMesh
          key={name} args={[geometry[name], undefined, MAX * per]} castShadow receiveShadow frustumCulled={false} userData={{ per }}
          ref={(m) => { if (m) meshes.current[name] = m; }}
        >
          <meshStandardMaterial ref={(m) => { if (m) asIndoor(m, 1.5); }} roughness={roughness} side={name === "skirt" || name === "apron" ? THREE.DoubleSide : THREE.FrontSide} />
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

function draw(meshes: Partial<Record<PartName, THREE.InstancedMesh>>, bodies: (Body | null)[], uniform: string, now: number) {
  const set = (name: PartName, i: number, m: THREE.Matrix4) => meshes[name]?.setMatrixAt(i, m);
  for (let i = 0; i < bodies.length; i++) {
    const p = bodies[i];
    if (!p) continue;
    const l = p.look;
    const s = l.scale;
    const move = Math.min(1, p.speed / 1.1) * (1 - p.sit);
    const swing = Math.sin(p.stride) * 0.5 * move;
    const breathe = Math.sin(now * 1.5 + p.key) * 0.004;
    const sitDrop = p.sit * (J.hip - 0.05 - p.seatHeight / s);
    const bob = Math.abs(Math.cos(p.stride)) * 0.022 * move;

    root.makeRotationY(p.yaw);
    root.setPosition(p.x, 0, p.z);
    root.scale(new THREE.Vector3(s, s, s));
    const hipY = J.hip - sitDrop + bob;

    a.copy(root); turn(a, 0, hipY, 0, 0.05 * move + p.work * 0.1);
    const spine = a.clone();
    b.copy(spine); b.scale(new THREE.Vector3(l.broad, 1 + breathe, 1)); set("torso", i, b);
    set("skirt", i, l.skirt && p.sit < 0.5 ? b : hidden);
    set("apron", i, p.actor ? hidden : b);
    b.copy(spine); turn(b, 0, J.neck - J.hip, 0.004, -0.04 * move + p.work * 0.16 + Math.sin(now * 0.6 + p.key) * 0.02); set("head", i, b);
    set("hairShort", i, l.hairStyle === 0 ? b : hidden); set("hairBob", i, l.hairStyle === 1 ? b : hidden); set("hairBun", i, l.hairStyle === 2 ? b : hidden);

    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const armSwing = swing * side * 0.85;
      const reach = p.work * (0.75 + Math.sin(now * 5 + k * 2.4) * 0.14) + p.sit * 0.62;
      a.copy(spine); turn(a, side * J.shoulderX * l.broad, J.shoulder - J.hip, 0, armSwing - reach, side * 0.09); set("upperArm", i * 2 + k, a);
      turn(a, 0, -J.elbow, 0, -0.16 - Math.max(0, -armSwing) * 0.5 - p.work * 0.75 - p.sit * 0.85); set("foreArm", i * 2 + k, a);
      turn(a, 0, -0.245, 0, 0); set("hand", i * 2 + k, a);
      if (k === 1) set("bag", i, l.bag && p.sit < 0.3 ? a : hidden);

      const leg = swing * side;
      const bent = p.sit * 1.5;
      a.copy(root); turn(a, side * J.hipX, hipY - 0.02, 0, -leg - bent); set("thigh", i * 2 + k, a);
      const knee = Math.max(0, Math.sin(p.stride * 1 + (side > 0 ? 0.9 : 0.9 + Math.PI))) * 0.75 * move;
      turn(a, 0, -(J.hip - J.knee) + 0.02, 0, knee + bent); set("shin", i * 2 + k, a);
      turn(a, 0, -(J.knee - 0.075), 0, -knee * 0.25 + leg * 0.3); set("shoe", i * 2 + k, a);
    }
    for (const [name, per, tint] of PARTS) {
      color.set(name === "apron" ? uniform : tint(l));
      for (let k = 0; k < per; k++) meshes[name]?.setColorAt(i * per + k, color);
    }
  }
  for (const [name, per] of PARTS) {
    const m = meshes[name];
    if (!m) continue;
    m.count = bodies.length * per;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.boundingSphere = null;
  }
}
