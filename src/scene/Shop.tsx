"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { staffOn, type Business, type DayResult, type Place, type Weekday } from "@/engine";
import { clock, dusk } from "@/state/clock";
import { stockLeft, type Actor } from "./crowd";
import {
  box,
  drawTexture,
  fuse,
  type Piece,
  glassMaterial,
  outdoorPaint,
  paint,
  useRelease,
  useSurface,
} from "./materials";
import { Props, Repeat } from "./Models";
import { pick } from "./wares";
import { People } from "./People";
import { PAINT } from "./views";
import type { Thought } from "./walk";
import type { Standing } from "./overlay";
import type { CounterBox, ShopPlan } from "./plan";
import { DeliveryBike, PavementBoard, Prints, SignLamps } from "./Dressing";

interface Props3D {
  side: Place;
  business: Business;
  before: Business;
  plan: ShopPlan;
  day: DayResult | null;
  weekday: Weekday;
  onPick?: (who: Actor | number, at: [number, number]) => void;
  thoughts?: { current: Thought[] };
  pickedId?: number | null;
  /** Told every frame where the chosen person stands, or null when they are not here. */
  found?: (at: Standing | null) => void;
  other?: React.ComponentProps<typeof People>["other"];
}

const font = (weight: number, size: number) => `${weight} ${size}px "Archivo Variable", Archivo, sans-serif`;

export function Shop({
  side,
  business,
  before,
  plan,
  day,
  weekday,
  onPick,
  thoughts,
  pickedId,
  found,
  other,
}: Props3D) {
  const { width: W, depth: D, height: H } = plan;
  const floor = useSurface(plan.style.floor, { indoor: true, roughness: 1.7 });
  const wall = useSurface("beige_wall_001", { tint: plan.style.wallTint, indoor: true, painted: true });
  const back = useSurface(plan.style.backWall, {
    tint: plan.style.backWall === "beige_wall_001" ? plan.style.wallTint : "#ffffff",
    indoor: true,
    painted: plan.style.backWall === "beige_wall_001",
  });
  const hours = business.open[weekday] ?? null;
  const geo = useRelease(
    useMemo(
      () => ({
        floor: box(W, 0.1, D),
        back: box(W, H, 0.1),
        side: box(0.1, H, D),
        ceiling: box(W, 0.1, D),
        skirting: box(W, 0.12, 0.03),
        skirtSide: box(0.03, 0.12, D),
      }),
      [W, D, H],
    ),
  );

  return (
    <group>
      <mesh geometry={geo.floor} material={floor} position={[0, -0.05, -D / 2]} receiveShadow />
      <mesh geometry={geo.back} material={back} position={[0, H / 2, -D - 0.05]} receiveShadow />
      <mesh geometry={geo.side} material={wall} position={[-W / 2 - 0.05, H / 2, -D / 2]} receiveShadow castShadow />
      <mesh geometry={geo.side} material={wall} position={[W / 2 + 0.05, H / 2, -D / 2]} receiveShadow castShadow />
      <mesh
        geometry={geo.ceiling}
        material={paint("#f3f1ec", 0.95, 0, true)}
        position={[0, H + 0.05, -D / 2]}
        receiveShadow
        castShadow
      />
      <mesh geometry={geo.skirting} material={paint(PAINT[side], 0.45, 0, true)} position={[0, 0.06, -D + 0.015]} />
      <mesh
        geometry={geo.skirtSide}
        material={paint(PAINT[side], 0.45, 0, true)}
        position={[-W / 2 + 0.015, 0.06, -D / 2]}
      />
      <mesh
        geometry={geo.skirtSide}
        material={paint(PAINT[side], 0.45, 0, true)}
        position={[W / 2 - 0.015, 0.06, -D / 2]}
      />
      <Front plan={plan} side={side} name={business.name} hours={hours} />
      {plan.counters.map((c, i) => (
        <Counter key={i} c={c} surface={plan.style.counter} front={PAINT[side]} />
      ))}
      {plan.style.service === "counter" && ["bakery", "tea", "ices"].includes(plan.style.goods ?? "bakery") && (
        <CoffeeMachine at={[-0.38, 0.92, -D + 0.36]} />
      )}
      <Props props={plan.props} />
      <Prints plan={plan} at={plan.prints} />
      <PavementBoard
        business={business}
        before={before}
        weekday={weekday}
        at={[plan.doorX - 1.02, 0, 0.72]}
        turn={0.22}
      />
      {business.delivery && <DeliveryBike at={[1.5, 0.02, 0.34]} color={PAINT[side]} />}
      {plan.goods.map((g, i) => {
        const p = business.products[g.product];
        return p ? (
          <Shelf key={`${g.model}${i}`} goods={g} day={day} productId={p.id} dailyStock={p.dailyStock ?? 0} />
        ) : null;
      })}
      <Board plan={plan} business={business} before={before} color={PAINT[side]} />
      <Lamps plan={plan} hours={hours} />
      {day && (
        <People
          day={day}
          plan={plan}
          staffCount={staffOn(business, weekday)}
          open={hours}
          uniform={PAINT[side]}
          onPick={onPick}
          thoughts={thoughts}
          pickedId={pickedId}
          found={found}
          other={other}
        />
      )}
    </group>
  );
}

/** The painted shopfront: frame, windows, sign and door. */
export function Front({
  plan,
  side,
  name,
  hours,
}: {
  plan: ShopPlan;
  side: Place;
  name: string;
  hours: { from: number; to: number } | null;
}) {
  const { width: W, height: H, doorX } = plan;
  const coat = outdoorPaint(PAINT[side], 0.72);
  const left = doorX - 0.56,
    right = doorX + 0.56;
  const windowW = W / 2 - right - 0.12;
  const windowX = right + windowW / 2;
  const glassH = H - 1.12;
  const sign = useSign(name, PAINT[side]);
  const letters = useRelease(
    useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          map: sign,
          transparent: true,
          roughness: 0.35,
          metalness: 0.1,
          emissive: "#ffe2b4",
          emissiveMap: sign,
          emissiveIntensity: 0,
        }),
      [sign],
    ),
  );
  useFrame(() => {
    letters.emissiveIntensity = dusk(clock.time / 3600) * 0.55;
  });
  const g = useRelease(
    useMemo(() => {
      const posts = [0, 1, 2, 3];
      const at = windowX - windowW / 2;
      return {
        // Everything painted the same colour is one piece, so the whole front draws in a single call.
        front: fuse([
          [box(W + 0.16, 0.62, 0.2, 0.02), 0, H - 0.21, 0.1],
          [box(W + 0.34, 0.14, 0.36, 0.02), 0, H + 0.15, 0.16],
          [box(W + 0.2, 0.05, 0.26, 0.01), 0, H - 0.54, 0.11],
          ...[-W / 2 + 0.01, W / 2 - 0.01].flatMap((x): Piece[] => [
            [box(0.26, H - 0.5, 0.24, 0.015), x, (H - 0.5) / 2, 0.1],
            [box(0.32, 0.36, 0.3, 0.015), x, 0.18, 0.1],
            [box(0.32, 0.1, 0.3, 0.015), x, H - 0.6, 0.1],
          ]),
          [box(windowW, 0.46, 0.12, 0.012), windowX, 0.23, 0.02],
          [box(windowW, 0.05, 0.24, 0.01), windowX, 0.485, 0.05],
          ...posts.map((i): Piece => [box(0.05, glassH, 0.07, 0.008), at + (i * windowW) / 3, 0.5 + glassH / 2, 0.03]),
          [box(windowW, 0.05, 0.07, 0.008), windowX, 0.5 + glassH - 0.12, 0.03],
          ...[left, right].map((x): Piece => [box(0.07, H - 0.62, 0.12, 0.008), x, (H - 0.62) / 2, 0.02]),
          [box(1.12, 0.06, 0.1, 0.008), doorX, 2.2, 0.02],
        ]),
        step: box(1.2, 0.04, 0.5),
        doorSide: box(0.1, 2.1, 0.045, 0.008),
        doorEnd: box(0.92, 0.12, 0.045, 0.008),
        doorFoot: box(0.92, 0.3, 0.045, 0.008),
      };
    }, [W, H, windowW, windowX, glassH, left, right, doorX]),
  );
  return (
    <group>
      <mesh geometry={g.front} material={coat} castShadow receiveShadow />
      <mesh position={[0, H - 0.21, 0.207]} material={letters}>
        <planeGeometry args={[W - 0.5, 0.5]} />
      </mesh>
      <SignLamps plan={plan} />
      <mesh material={glassMaterial()} position={[windowX, 0.5 + glassH / 2, 0.02]} renderOrder={4}>
        <planeGeometry args={[windowW, glassH]} />
      </mesh>
      <mesh material={glassMaterial()} position={[doorX, 2.2 + (H - 2.8) / 2, 0.02]} renderOrder={4}>
        <planeGeometry args={[1.1, H - 2.85]} />
      </mesh>
      <mesh geometry={g.step} material={paint("#8d8f8c", 0.9)} position={[doorX, -0.01, 0.24]} receiveShadow />
      <Door x={left + 0.05} g={g} coat={coat} hours={hours} />
    </group>
  );
}

function Door({
  x,
  g,
  coat,
  hours,
}: {
  x: number;
  g: Record<"doorSide" | "doorEnd" | "doorFoot", THREE.BufferGeometry>;
  coat: THREE.Material;
  hours: { from: number; to: number } | null;
}) {
  const hinge = useRef<THREE.Group>(null);
  const [isOpen, setOpen] = useState(false);
  const label = useRelease(
    useMemo(
      () =>
        drawTexture(256, 160, (c) => {
          c.fillStyle = isOpen ? "#fbfaf6" : "#26282c";
          c.fillRect(0, 0, 256, 160);
          c.fillStyle = isOpen ? "#1b1e1d" : "#fbfaf6";
          c.font = font(700, 64);
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.fillText(isOpen ? "Open" : "Closed", 128, 84);
        }),
      [isOpen],
    ),
  );
  useFrame((_, dt) => {
    const now = hours !== null && clock.time >= hours.from * 3600 && clock.time < hours.to * 3600;
    if (now !== isOpen) setOpen(now);
    if (hinge.current) hinge.current.rotation.y += ((now ? 1.75 : 0) - hinge.current.rotation.y) * Math.min(1, dt * 4);
  });
  return (
    <group ref={hinge} position={[x, 0, 0.02]}>
      <mesh geometry={g.doorSide} material={coat} position={[0.05, 1.07, 0]} castShadow />
      <mesh geometry={g.doorSide} material={coat} position={[0.95, 1.07, 0]} castShadow />
      <mesh geometry={g.doorEnd} material={coat} position={[0.5, 2.06, 0]} />
      <mesh geometry={g.doorFoot} material={coat} position={[0.5, 0.17, 0]} />
      <mesh material={glassMaterial()} position={[0.5, 1.15, 0]} renderOrder={4}>
        <planeGeometry args={[0.84, 1.75]} />
      </mesh>
      <mesh position={[0.5, 1.5, 0.012]}>
        <planeGeometry args={[0.32, 0.2]} />
        <meshStandardMaterial map={label} roughness={0.6} />
      </mesh>
      <mesh material={paint("#b99a5b", 0.25, 1)} position={[0.9, 1.05, 0.06]}>
        <cylinderGeometry args={[0.012, 0.012, 0.34, 10]} />
      </mesh>
    </group>
  );
}

function useSign(name: string, color: string) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.fonts.load(font(800, 120), name).then(
      () => setReady(true),
      () => setReady(true),
    );
  }, [name]);
  return useRelease(
    useMemo(
      () =>
        drawTexture(2048, 136, (c) => {
          void ready;
          void color;
          c.clearRect(0, 0, 2048, 136);
          let size = 112;
          c.textAlign = "center";
          c.textBaseline = "middle";
          (c as CanvasRenderingContext2D & { fontStretch: string }).fontStretch = "expanded";
          do {
            c.font = font(760, size);
            size -= 4;
          } while (c.measureText(name).width > 1900 && size > 40);
          c.fillStyle = "rgba(0,0,0,.35)";
          c.fillText(name, 1027, 75);
          c.fillStyle = "#f4ead2";
          c.fillText(name, 1024, 71);
        }),
      [name, color, ready],
    ),
  );
}

function Counter({ c, surface, front }: { c: CounterBox; surface: string; front: string }) {
  const top = useSurface("marble_01", { tint: "#f4f2ee", roughness: 0.5, indoor: true });
  const wood = useSurface(surface, { tint: "#f2d9b8", indoor: true });
  const g = useRelease(
    useMemo(() => {
      const body = c.glass ? c.h * 0.96 : c.h - 0.04;
      const count = Math.floor(c.w / 0.062);
      const slats =
        c.d < 0.75 && c.w > 1.5
          ? fuse(
              Array.from({ length: count }, (_, i): Piece => {
                const slat = box(0.04, body - 0.14, 0.024, 0.006),
                  uv = slat.attributes.uv!;
                // The grain runs up each slat, and no two slats are cut from the same spot.
                for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k) + i * 0.37, uv.getX(k) + i * 0.61);
                return [slat, -c.w / 2 + (i + 0.5) * (c.w / count), body / 2 + 0.035, c.d / 2 + 0.014];
              }),
            )
          : null;
      return {
        slats,
        body: box(c.w, body, c.d, 0.01),
        top: box(c.w + 0.06, 0.04, c.d + 0.08, 0.012),
        kick: box(c.w - 0.06, 0.1, c.d - 0.06),
        shelf: box(c.w - 0.04, 0.015, c.d - 0.12),
        frame: box(0.025, 0.46, 0.025),
      };
    }, [c]),
  );
  const bodyH = c.glass ? c.h * 0.96 : c.h - 0.04;
  return (
    <group position={[c.x, 0, c.z]}>
      <mesh
        geometry={g.body}
        material={g.slats ? paint(front, 0.6, 0, true) : wood}
        position={[0, bodyH / 2, 0]}
        castShadow
        receiveShadow
      />
      <mesh geometry={g.top} material={top} position={[0, c.h - 0.02, 0]} castShadow receiveShadow />
      {g.slats && <mesh geometry={g.slats} material={wood} castShadow receiveShadow />}
      {c.glass && (
        <group position={[0, c.h, 0]}>
          <mesh geometry={g.shelf} material={glassMaterial()} position={[0, 0.25, 0]} />
          {(
            [
              [-1, 1],
              [1, 1],
              [-1, -1],
              [1, -1],
            ] as const
          ).map(([sx, sz]) => (
            <mesh
              key={`${sx}${sz}`}
              geometry={g.frame}
              material={paint("#b99a5b", 0.28, 1, true)}
              position={[sx * (c.w / 2 - 0.02), 0.23, sz * (c.d / 2 - 0.04)]}
            />
          ))}
          <mesh geometry={g.top} material={top} position={[0, 0.475, 0]} scale={[0.985, 0.6, 0.94]} castShadow />
          <mesh material={glassMaterial()} position={[0, 0.23, c.d / 2 - 0.04]} renderOrder={5}>
            <planeGeometry args={[c.w - 0.05, 0.46]} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Espresso machine built from simple metal parts. */
function CoffeeMachine({ at }: { at: [number, number, number] }) {
  const steel = paint("#8e9496", 0.42, 0.9, true),
    dark = paint("#1c1d1f", 0.4, 0, true),
    brass = paint("#b99a5b", 0.25, 1, true);
  const g = useRelease(
    useMemo(
      () => ({
        base: box(0.98, 0.1, 0.5, 0.02),
        body: box(0.94, 0.26, 0.34, 0.04),
        top: box(1.0, 0.05, 0.5, 0.015),
        leg: box(0.06, 0.2, 0.34, 0.01),
        tray: box(0.86, 0.02, 0.26),
      }),
      [],
    ),
  );
  return (
    <group position={at}>
      <mesh geometry={g.base} material={steel} position={[0, 0.06, 0]} castShadow />
      <mesh geometry={g.tray} material={dark} position={[0, 0.115, 0.1]} />
      {[-0.44, 0.44].map((x) => (
        <mesh key={x} geometry={g.leg} material={dark} position={[x, 0.2, -0.05]} />
      ))}
      <mesh geometry={g.body} material={steel} position={[0, 0.42, -0.03]} castShadow />
      <mesh geometry={g.top} material={steel} position={[0, 0.58, 0]} castShadow />
      {[-0.28, 0, 0.28].map((x) => (
        <group key={x} position={[x, 0.3, 0.13]}>
          <mesh material={steel} castShadow>
            <cylinderGeometry args={[0.042, 0.05, 0.08, 18]} />
          </mesh>
          <mesh material={dark} position={[0, -0.045, 0.1]} rotation={[Math.PI / 2 - 0.1, 0, 0]}>
            <cylinderGeometry args={[0.013, 0.016, 0.15, 10]} />
          </mesh>
          <mesh material={brass} position={[0, 0.13, 0.03]}>
            <cylinderGeometry args={[0.014, 0.014, 0.05, 10]} />
          </mesh>
        </group>
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <mesh
          key={i}
          material={paint("#f4f2ec", 0.3, 0, true)}
          position={[-0.4 + (i % 5) * 0.2, 0.64 + Math.floor(i / 5) * 0.055, (i % 2) * 0.1 - 0.06]}
          castShadow
        >
          <cylinderGeometry args={[0.042, 0.03, 0.055, 16]} />
        </mesh>
      ))}
    </group>
  );
}

/** Goods on display. They run out as the simulated day sells them. */
function Shelf({
  goods,
  day,
  productId,
  dailyStock,
}: {
  goods: ShopPlan["goods"][number];
  day: DayResult | null;
  productId: string;
  dailyStock: number;
}) {
  const total = goods.spots.length;
  const [shown, setShown] = useState(total);
  const at = useMemo(
    () =>
      goods.spots.slice(0, shown).map(([x, y, z, turn]) => ({
        at: [x, y, z] as [number, number, number],
        turn: turn ?? 0,
        scale: goods.scale,
        ...(goods.colors ? { color: pick(goods.colors, Math.round(x * 4 + z * 3)) } : {}),
      })),
    [goods, shown],
  );
  const wait = useRef(0);
  useFrame((_, dt) => {
    wait.current += dt;
    if (wait.current < 0.2) return;
    wait.current = 0;
    const left = !day
      ? total
      : dailyStock > 0
        ? Math.ceil(stockLeft(day, productId, dailyStock, clock.time) * total)
        : dailyStock === 0
          ? total
          : 0;
    if (left !== shown) setShown(left);
  });
  return <Repeat model={goods.model} at={at} capacity={total} />;
}

/** Shortens a name that would not fit, and lets the canvas squeeze it only slightly. */
function fit(c: CanvasRenderingContext2D, text: string, room: number): string {
  if (c.measureText(text).width <= room) return text;
  let cut = text;
  while (cut.length > 3 && c.measureText(`${cut}…`).width > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Price board. Changed prices are drawn as a fresh chalk correction. */
function Board({
  plan,
  business,
  before,
  color,
}: {
  plan: ShopPlan;
  business: Business;
  before: Business;
  color: string;
}) {
  const { board } = plan;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.fonts.load(font(600, 40)).then(
      () => setReady(true),
      () => setReady(true),
    );
  }, []);
  const map = useRelease(
    useMemo(
      () =>
        drawTexture(1400, Math.round((1400 * board.h) / board.w), (c) => {
          void ready;
          const { width, height } = c.canvas;
          c.fillStyle = "#1d2321";
          c.fillRect(0, 0, width, height);
          const items = business.products.slice(0, 8);
          const rows = Math.ceil(items.length / 2);
          const rowH = (height - 60) / rows;
          const size = Math.min(58, rowH * 0.62);
          // Prices in the hundreds read better without cents.
          const whole = items.every((p) => p.price >= 20);
          c.textBaseline = "middle";
          items.forEach((p, i) => {
            const col = Math.floor(i / rows),
              x = 56 + col * (width / 2 - 8),
              y = 30 + rowH * ((i % rows) + 0.5),
              end = x + width / 2 - 100;
            const old = before.products.find((q) => q.id === p.id);
            const changed = !old || old.price !== p.price;
            const price = `${business.currency}${whole ? Math.round(p.price).toLocaleString("en-US") : p.price.toFixed(2)}`;
            c.textAlign = "right";
            c.font = font(700, size);
            c.fillStyle = changed ? "#ffd166" : "#f3efe4";
            c.fillText(price, end, y);
            const room = end - x - c.measureText(price).width - 24;
            c.font = font(560, size);
            c.textAlign = "left";
            c.fillStyle = "#f3efe4";
            c.fillText(fit(c, p.name, room * 1.12), x, y, room);
          });
        }),
      [business, before, board, ready],
    ),
  );
  return (
    <group position={[board.x, board.y, board.z]}>
      <mesh castShadow>
        <boxGeometry args={[board.w + 0.1, board.h + 0.1, 0.04]} />
        <primitive object={paint(color, 0.4, 0, true)} attach="material" />
      </mesh>
      <mesh position={[0, 0, 0.024]}>
        <planeGeometry args={[board.w, board.h]} />
        <meshStandardMaterial map={map} roughness={0.85} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.3} />
      </mesh>
    </group>
  );
}

const LAMP = 0.7;

function Lamps({ plan, hours }: { plan: ShopPlan; hours: { from: number; to: number } | null }) {
  const group = useRef<THREE.Group>(null);
  const bulb = useRelease(
    useMemo(
      () => new THREE.MeshStandardMaterial({ color: "#fff3dc", emissive: "#ffcf8f", emissiveIntensity: 2.2 }),
      [],
    ),
  );
  useFrame((_, dt) => {
    const on = hours !== null && clock.time > hours.from * 3600 - 1800 && clock.time < hours.to * 3600 + 1200;
    const hour = clock.time / 3600;
    const dusk = Math.max(0, Math.min(1, Math.abs(hour - 12.5) / 6 - 0.35));
    const target = on ? 7 + dusk * 13 : 0;
    group.current?.children.forEach((c) => {
      if (c instanceof THREE.PointLight) c.intensity += (target - c.intensity) * Math.min(1, dt * 3);
    });
    bulb.emissiveIntensity += ((on ? 2.4 : 0) - bulb.emissiveIntensity) * Math.min(1, dt * 3);
  });
  const at = useMemo(
    () =>
      plan.lamps.map(([x, z]) => ({ at: [x, plan.height - 1.17 * LAMP, z] as [number, number, number], scale: LAMP })),
    [plan],
  );
  // Two real lights per shop are enough; the rest of the glow comes from the bulbs and bounce light.
  const lights = useMemo(() => {
    const z = plan.lamps.map((l) => l[1]);
    const mid = (Math.min(...z) + Math.max(...z)) / 2;
    return [
      [0.4, Math.min(...z) + 0.6],
      [0.6, mid + 1.4],
    ] as const;
  }, [plan]);
  return (
    <group ref={group}>
      <Repeat model="modern_ceiling_lamp_01" at={at} />
      {at.map((l, i) => (
        <mesh key={i} material={bulb} position={[l.at[0], l.at[1] + 0.4 * LAMP, l.at[2]]}>
          <sphereGeometry args={[0.04, 12, 10]} />
        </mesh>
      ))}
      {lights.map(([x, z], i) => (
        <pointLight
          key={i}
          position={[x, plan.height - 0.7, z]}
          color="#ffe0b8"
          distance={8}
          decay={1.7}
          intensity={5}
        />
      ))}
    </group>
  );
}
