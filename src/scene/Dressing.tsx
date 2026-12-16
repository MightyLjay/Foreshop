"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { rng } from "@/engine/random";
import type { Business, Weekday } from "@/engine";
import { clock } from "@/state/clock";
import { dusk } from "@/state/clock";
import { asIndoor } from "./lighting";
import { box, drawTexture, fuse, outdoorPaint, paint, useRelease, type Piece } from "./materials";
import type { ShopPlan } from "./plan";

const CHALK = "#f3efe4",
  FRESH = "#ffd166";
const font = (weight: number, size: number) => `${weight} ${size}px "Archivo Variable", Archivo, sans-serif`;

function useFont(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.fonts.load(font(700, 40)).then(
      () => setReady(true),
      () => setReady(true),
    );
  }, []);
  return ready;
}

/* Framed prints */

const PRINTS = 4;
/** Four prints on one sheet: hills, leaves, shapes and a still life. */
function drawPrints(c: CanvasRenderingContext2D) {
  const W = 256,
    H = 352;
  const mat = (i: number, draw: () => void) => {
    c.save();
    c.translate(i * W, 0);
    c.fillStyle = "#f4efe4";
    c.fillRect(0, 0, W, H);
    c.beginPath();
    c.rect(30, 34, W - 60, H - 68);
    c.clip();
    draw();
    c.restore();
  };
  mat(0, () => {
    c.fillStyle = "#e9d3ab";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#cf6f43";
    c.beginPath();
    c.arc(168, 118, 34, 0, 7);
    c.fill();
    [
      ["#8fa79a", 190, 26, 0.021],
      ["#4d7364", 226, 22, 0.03],
      ["#1f4a3d", 264, 18, 0.026],
    ].forEach(([color, y, a, f], i) => {
      c.fillStyle = color as string;
      c.beginPath();
      c.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) c.lineTo(x, (y as number) + Math.sin(x * (f as number) + i * 2) * (a as number));
      c.lineTo(W, H);
      c.fill();
    });
  });
  mat(1, () => {
    c.fillStyle = "#dfe5da";
    c.fillRect(0, 0, W, H);
    c.strokeStyle = "#29503f";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(128, 320);
    c.quadraticCurveTo(118, 180, 140, 60);
    c.stroke();
    for (let i = 0; i < 9; i++) {
      const y = 290 - i * 26,
        x = 124 + i * 1.6,
        s = i % 2 ? 1 : -1,
        l = 62 - i * 3.5;
      c.fillStyle = i % 3 ? "#3d6b55" : "#6c957c";
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + s * l * 0.4, y - 40, x + s * l, y - 30);
      c.quadraticCurveTo(x + s * l * 0.6, y + 2, x, y);
      c.fill();
    }
  });
  mat(2, () => {
    c.fillStyle = "#f0e2cf";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#24408f";
    c.beginPath();
    c.arc(92, 132, 46, 0, 7);
    c.fill();
    c.fillStyle = "#d79a3c";
    c.fillRect(118, 150, 78, 118);
    c.fillStyle = "#b4533a";
    c.beginPath();
    c.arc(140, 268, 52, Math.PI, 0);
    c.fill();
    c.fillStyle = "#1e2a27";
    c.fillRect(48, 268, 160, 7);
  });
  mat(3, () => {
    c.fillStyle = "#c9d3d2";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#a87f5b";
    c.fillRect(0, 238, W, H);
    c.fillStyle = "#f3efe6";
    c.beginPath();
    c.ellipse(118, 190, 42, 52, 0, 0, 7);
    c.fill();
    c.fillRect(102, 118, 32, 40);
    c.fillStyle = "#c2432f";
    c.beginPath();
    c.arc(176, 226, 24, 0, 7);
    c.fill();
    c.fillStyle = "#d9a63a";
    c.beginPath();
    c.arc(200, 244, 18, 0, 7);
    c.fill();
    c.strokeStyle = "#2b4a3c";
    c.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.moveTo(118, 122);
      c.quadraticCurveTo(100 + i * 10, 84, 72 + i * 23, 62 + (i % 2) * 12);
      c.stroke();
      c.fillStyle = i % 2 ? "#e3b04b" : "#d9765a";
      c.beginPath();
      c.arc(72 + i * 23, 60 + (i % 2) * 12, 11, 0, 7);
      c.fill();
    }
  });
}

let prints: THREE.MeshStandardMaterial | null = null;
const printMaterial = () =>
  (prints ??= asIndoor(
    new THREE.MeshStandardMaterial({ map: drawTexture(256 * PRINTS, 352, drawPrints), roughness: 0.6 }),
    1.4,
  ));

/** Prints hung on the side walls. `at` gives the distance from the front of the shop. */
export function Prints({
  plan,
  at,
}: {
  plan: ShopPlan;
  at: { side: -1 | 1; z: number; y?: number; print: number; size?: number }[];
}) {
  const g = useRelease(
    useMemo(() => {
      const frames: THREE.BufferGeometry[] = [],
        sheets: THREE.BufferGeometry[] = [];
      for (const p of at) {
        const w = 0.58 * (p.size ?? 1),
          h = 0.8 * (p.size ?? 1);
        const place = (geometry: THREE.BufferGeometry) =>
          geometry.rotateY(-p.side * (Math.PI / 2)).translate(p.side * (plan.width / 2 - 0.016), p.y ?? 1.78, p.z);
        frames.push(
          place(
            fuse([
              [box(w + 0.05, 0.028, 0.034), 0, h / 2 + 0.01, 0],
              [box(w + 0.05, 0.028, 0.034), 0, -h / 2 - 0.01, 0],
              [box(0.028, h + 0.02, 0.034), -w / 2 - 0.01, 0, 0],
              [box(0.028, h + 0.02, 0.034), w / 2 + 0.01, 0, 0],
            ]),
          ),
        );
        const sheet = new THREE.PlaneGeometry(w, h);
        const uv = sheet.attributes.uv!;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + (p.print % PRINTS)) / PRINTS);
        sheets.push(place(sheet.translate(0, 0, 0.004)));
      }
      return {
        frames: fuse(frames.map((x): Piece => [x, 0, 0, 0])),
        sheets: fuse(sheets.map((x): Piece => [x, 0, 0, 0])),
      };
    }, [plan, at]),
  );
  return (
    <>
      <mesh geometry={g.frames} material={paint("#5d4530", 0.55, 0, true)} castShadow />
      <mesh geometry={g.sheets} material={printMaterial()} receiveShadow />
    </>
  );
}

/* Lamps over the sign */

/** Three brass swan-neck lamps that light the sign when the sun goes down. */
export function SignLamps({ plan }: { plan: ShopPlan }) {
  const xs = useMemo(() => [-plan.width * 0.3, 0, plan.width * 0.3], [plan]);
  const g = useRelease(
    useMemo(() => {
      const neck = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          [
            [0, 0, 0],
            [0, 0.2, 0.1],
            [0, 0.26, 0.32],
            [0, 0.17, 0.47],
          ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        ),
        16,
        0.013,
        7,
      );
      const shade = new THREE.LatheGeometry(
        [
          [0.018, 0.05],
          [0.032, 0.035],
          [0.05, 0],
          [0.1, -0.055],
          [0.104, -0.065],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        20,
      ).rotateX(0.42);
      const bulb = new THREE.SphereGeometry(0.036, 10, 8);
      const pool = new THREE.PlaneGeometry(2.3, 0.6);
      return {
        brass: fuse(
          xs.flatMap((x): Piece[] => [
            [neck, x, 0, 0],
            [shade, x, 0.14, 0.49],
            [box(0.07, 0.07, 0.02, 0.006), x, 0, 0],
          ]),
        ),
        bulbs: fuse(xs.map((x): Piece => [bulb, x, 0.105, 0.475])),
        pools: fuse(xs.map((x): Piece => [pool, x, 0, 0])),
      };
    }, [xs]),
  );
  const m = useRelease(
    useMemo(
      () => ({
        brass: new THREE.MeshStandardMaterial({
          color: "#a98543",
          roughness: 0.32,
          metalness: 1,
          side: THREE.DoubleSide,
        }),
        bulb: new THREE.MeshStandardMaterial({ color: "#f6ead2", emissive: "#ffd49a", emissiveIntensity: 0 }),
        pool: new THREE.MeshBasicMaterial({
          map: glow(),
          color: "#ffcf94",
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      }),
      [],
    ),
  );
  useFrame(() => {
    const d = dusk(clock.time / 3600);
    m.bulb.emissiveIntensity = d * 3.4;
    m.pool.opacity = d * 0.5;
  });
  const H = plan.height;
  return (
    <group>
      {/* No shadow: it would fall across the name of the shop. */}
      <mesh geometry={g.brass} material={m.brass} position={[0, H + 0.02, 0.3]} />
      <mesh geometry={g.bulbs} material={m.bulb} position={[0, H + 0.02, 0.3]} />
      <mesh geometry={g.pools} material={m.pool} position={[0, H - 0.2, 0.213]} renderOrder={3} />
    </group>
  );
}

let soft: THREE.CanvasTexture | null = null;
/** Round, soft patch of light, brightest near the top. */
export function glow() {
  return (soft ??= drawTexture(256, 128, (c) => {
    const g = c.createRadialGradient(128, 30, 4, 128, 40, 118);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.35, "#8a8a8a");
    g.addColorStop(1, "#000");
    c.fillStyle = "#000";
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 128);
  }));
}

/* Pavement board */

const hourName = (h: number) =>
  `${Math.floor(h) % 12 || 12}${h % 1 ? `:${String(Math.round((h % 1) * 60)).padStart(2, "0")}` : ""} ${h % 24 < 12 ? "am" : "pm"}`;

/** What a shop would chalk up outside today: what is new if anything is, otherwise its best seller. */
export function boardText(
  now: Business,
  before: Business,
  day: Weekday,
): { small: string; big: string; was: string | null; foot: string; freshBig: boolean; freshFoot: boolean } {
  const cost = (n: number) => `${now.currency}${n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2)}`;
  const old = (id: string) => before.products.find((p) => p.id === id);
  const added = now.products.find((p) => !old(p.id));
  const moved = now.products
    .filter((p) => {
      const o = old(p.id);
      return o && o.price !== p.price;
    })
    .sort((a, b) => b.share - a.share)[0];
  const top = added ?? moved ?? [...now.products].sort((a, b) => b.share - a.share)[0];
  const h = now.open[day],
    was = before.open[day];
  const foot = h ? `Open ${hourName(h.from)} to ${hourName(h.to)}` : "Closed today";
  const offer = now.offers?.find(
    (o) =>
      h && !before.offers?.some((b) => JSON.stringify(b) === JSON.stringify(o)) && (!o.days || o.days.includes(day)),
  );
  if (offer && !added) {
    const timed = offer.from !== undefined && offer.to !== undefined;
    const what = now.products.find((p) => p.id === offer.product)?.name ?? (timed ? "Happy hour" : "Everything");
    return {
      small: offer.group ? `For ${offer.group}` : what,
      big: offer.twoForOne ? "2 for 1" : `${Math.round(-offer.percent)}% off`,
      was: null,
      foot: timed ? `${hourName(offer.from!)} to ${hourName(offer.to!)}` : foot,
      freshBig: true,
      freshFoot: timed,
    };
  }
  if (now.delivery && !before.delivery && !added && !moved)
    return { small: "Order from home", big: "We deliver", was: null, foot, freshBig: true, freshFoot: false };
  return {
    small: added ? `New: ${added.name}` : (top?.name ?? ""),
    big: top ? cost(top.price) : "",
    was: moved && !added ? cost(old(moved.id)!.price) : null,
    foot,
    freshBig: Boolean(added ?? moved),
    freshFoot: h?.from !== was?.from || h?.to !== was?.to,
  };
}

export function PavementBoard({
  business,
  before,
  weekday,
  at,
  turn,
}: {
  business: Business;
  before: Business;
  weekday: Weekday;
  at: [number, number, number];
  turn: number;
}) {
  const ready = useFont();
  const map = useRelease(
    useMemo(
      () =>
        drawTexture(400, 600, (c) => {
          void ready;
          const t = boardText(business, before, weekday);
          const write = (text: string, y: number, size: number, weight: number, color: string) => {
            c.font = font(weight, size);
            c.fillStyle = color;
            c.textAlign = "center";
            c.textBaseline = "middle";
            const words = text.split(" "),
              lines: string[] = [];
            for (const w of words) {
              const last = lines.at(-1);
              if (last !== undefined && c.measureText(`${last} ${w}`).width < 340)
                lines[lines.length - 1] = `${last} ${w}`;
              else lines.push(w);
            }
            lines
              .slice(0, 2)
              .forEach((l, i) => c.fillText(l, 200, y + (i - (Math.min(2, lines.length) - 1) / 2) * size * 1.08, 350));
          };
          c.fillStyle = "#1b211f";
          c.fillRect(0, 0, 400, 600);
          c.strokeStyle = "rgba(243,239,228,.4)";
          c.lineWidth = 3;
          c.strokeRect(20, 20, 360, 560);
          write(t.small, 128, 52, 620, CHALK);
          write(t.big, 282, t.big.length > 6 ? 84 : 112, 780, t.freshBig ? FRESH : CHALK);
          if (t.was) {
            write(t.was, 384, 46, 560, "rgba(243,239,228,.7)");
            const w = c.measureText(t.was).width;
            c.strokeStyle = FRESH;
            c.lineWidth = 6;
            c.beginPath();
            c.moveTo(200 - w / 2 - 8, 392);
            c.lineTo(200 + w / 2 + 8, 376);
            c.stroke();
          }
          write(t.foot, 500, 40, 600, t.freshFoot ? FRESH : CHALK);
        }),
      [business, before, weekday, ready],
    ),
  );
  const g = useRelease(
    useMemo(() => {
      const W = 0.56,
        H = 0.92;
      const side = fuse([
        [box(0.045, H, 0.03, 0.005), -W / 2, H / 2, 0],
        [box(0.045, H, 0.03, 0.005), W / 2, H / 2, 0],
        [box(W, 0.045, 0.03, 0.005), 0, H - 0.02, 0],
        [box(W, 0.045, 0.03, 0.005), 0, 0.13, 0],
      ]);
      return {
        frame: fuse([
          [side.clone().rotateX(-0.2), 0, 0, 0.19],
          [side.clone().rotateX(0.2), 0, 0, -0.19],
        ]),
        face: new THREE.PlaneGeometry(W - 0.03, H - 0.16),
      };
    }, []),
  );
  return (
    <group position={at} rotation={[0, turn, 0]}>
      <mesh geometry={g.frame} material={paint("#7a5638", 0.6)} castShadow />
      {[1, -1].map((s) => (
        <group key={s} rotation={[0, s < 0 ? Math.PI : 0, 0]}>
          <mesh geometry={g.face} position={[0, 0.52, 0.092]} rotation={[-0.2, 0, 0]} castShadow>
            <meshStandardMaterial
              map={map}
              roughness={0.9}
              emissive="#ffffff"
              emissiveMap={map}
              emissiveIntensity={0.12}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* Street furniture */

/** Young street tree: a forked trunk and a crown of individual leaves. */
export function Tree({ at, seed = 1, size = 1 }: { at: [number, number, number]; seed?: number; size?: number }) {
  const g = useRelease(
    useMemo(() => {
      const next = rng(seed * 977 + 5);
      const limbs: THREE.BufferGeometry[] = [];
      const tips: THREE.Vector3[] = [];
      const grow = (from: THREE.Vector3, dir: THREE.Vector3, length: number, r: number, level: number) => {
        const to = from.clone().addScaledVector(dir, length);
        const mid = from
          .clone()
          .lerp(to, 0.5)
          .add(new THREE.Vector3((next() - 0.5) * 0.1, 0, (next() - 0.5) * 0.1));
        limbs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, to]), 5, r, level ? 5 : 8));
        if (level >= 2) {
          tips.push(to, mid);
          return;
        }
        for (let i = 0; i < (level ? 4 : 5); i++) {
          const a = (i / (level ? 4 : 5)) * 6.283 + next() * 0.9,
            spread = level ? 0.85 : 0.62;
          grow(
            to.clone().addScaledVector(dir, -0.16 * i * (level ? 0.6 : 1)),
            new THREE.Vector3(Math.cos(a) * spread, 0.85 + next() * 0.3, Math.sin(a) * spread).normalize(),
            length * (level ? 0.62 : 0.46) * (0.8 + next() * 0.4),
            r * 0.52,
            level + 1,
          );
        }
      };
      grow(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0.02, 1, 0).normalize(), 2.1, 0.062, 0);
      const count = tips.length * 92;
      const pos: number[] = [],
        normal: number[] = [],
        color: number[] = [];
      const centre = new THREE.Vector3(0, 3.1, 0);
      const m = new THREE.Matrix4(),
        p = new THREE.Vector3(),
        n = new THREE.Vector3(),
        tone = new THREE.Color();
      const leaf: [number, number, number][] = [
        [0, 0, 0],
        [0.034, 0.05, 0.012],
        [0, 0.115, 0],
        [0, 0, 0],
        [0, 0.115, 0],
        [-0.034, 0.05, 0.012],
      ];
      for (let i = 0; i < count; i++) {
        const tip = tips[i % tips.length]!;
        const r = 0.45 * Math.cbrt(next()),
          u = next() * 2 - 1,
          a = next() * 6.283,
          s = Math.sqrt(1 - u * u);
        const spot = new THREE.Vector3(
          tip.x + r * s * Math.cos(a),
          tip.y + r * u * 0.8 + 0.06,
          tip.z + r * s * Math.sin(a),
        );
        m.makeRotationFromEuler(new THREE.Euler(next() * 3 - 1.5, next() * 6.283, next() * 3 - 1.5));
        // Leaves are shaded as one soft crown, not as hundreds of separate cards.
        n.copy(spot).sub(centre).normalize();
        const inside = Math.min(1, spot.distanceTo(centre) / 1.15);
        tone.setHSL(0.255 + next() * 0.045, 0.34 + next() * 0.12, 0.1 + inside * 0.13 + next() * 0.07);
        const k = 0.52 + next() * 0.34;
        for (const v of leaf) {
          p.set(v[0] * k, v[1] * k, v[2] * k)
            .applyMatrix4(m)
            .add(spot);
          pos.push(p.x, p.y, p.z);
          normal.push(n.x, n.y, n.z);
          color.push(tone.r, tone.g, tone.b);
        }
      }
      const leaves = new THREE.BufferGeometry();
      leaves.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      leaves.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
      leaves.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
      return {
        trunk: fuse(limbs.map((l): Piece => [l, 0, 0, 0])),
        leaves,
        grate: fuse([[box(0.9, 0.012, 0.9), 0, 0.004, 0]]),
      };
    }, [seed]),
  );
  const green = useRelease(
    useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), []),
  );
  return (
    <group position={at} scale={size}>
      <mesh geometry={g.trunk} material={paint("#5b4a3c", 0.95)} castShadow receiveShadow />
      <mesh geometry={g.leaves} material={green} castShadow receiveShadow />
      <mesh geometry={g.grate} material={paint("#2c2a27", 0.9)} receiveShadow />
    </group>
  );
}

/** City bicycle leaning on the wall. */
export function Bicycle({
  at,
  turn = 0,
  color = "#8a3b2c",
}: {
  at: [number, number, number];
  turn?: number;
  color?: string;
}) {
  const g = useRelease(
    useMemo(() => {
      const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
      const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number): Piece => [
        new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, r, 7),
        0,
        0,
        0,
      ];
      const bend = (points: THREE.Vector3[], r: number): Piece => [
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 18, r, 7),
        0,
        0,
        0,
      ];
      const back = V(-0.52, 0.34),
        front = V(0.54, 0.34),
        crank = V(-0.08, 0.3),
        seat = V(-0.22, 0.8),
        head = V(0.35, 0.84),
        low = V(0.39, 0.7);
      const wheel = (c: THREE.Vector3): Piece[] => [[new THREE.TorusGeometry(0.335, 0.018, 8, 40), c.x, c.y, 0]];
      const metal = (c: THREE.Vector3): Piece[] => [
        [new THREE.TorusGeometry(0.312, 0.009, 6, 40), c.x, c.y, 0],
        [new THREE.CylinderGeometry(0.022, 0.022, 0.07, 10).rotateX(Math.PI / 2), c.x, c.y, 0],
        ...Array.from({ length: 14 }, (_, i): Piece => [
          box(0.0026, 0.62, 0.0026).rotateZ((i / 14) * Math.PI),
          c.x,
          c.y,
          (i % 2 ? 1 : -1) * 0.009,
        ]),
      ];
      return {
        frame: fuse([
          rod(crank, seat, 0.015),
          rod(crank, low, 0.017),
          rod(seat.clone().lerp(crank, 0.12), head.clone().lerp(low, 0.25), 0.014),
          rod(head, low, 0.018),
          rod(crank, back, 0.01),
          rod(seat.clone().lerp(crank, 0.14), back, 0.009),
          bend([low, V(0.43, 0.56), front], 0.012),
          bend([V(-0.86, 0.45), V(-0.74, 0.64), V(-0.52, 0.715), V(-0.3, 0.64)], 0.012),
          bend([V(0.24, 0.62), V(0.45, 0.715), V(0.72, 0.66), V(0.86, 0.5)], 0.012),
        ]),
        metal: fuse([
          ...metal(back),
          ...metal(front),
          rod(head, V(0.33, 0.98), 0.011),
          bend(
            [V(0.16, 0.98, 0.26), V(0.3, 1.0, 0.18), V(0.36, 0.98, 0), V(0.3, 1.0, -0.18), V(0.16, 0.98, -0.26)],
            0.011,
          ),
          rod(seat, V(-0.25, 0.93), 0.012),
          [new THREE.TorusGeometry(0.085, 0.006, 6, 24), crank.x, crank.y, 0.035],
          rod(V(-0.08, 0.3, 0.05), V(0, 0.16, 0.05), 0.008),
          rod(V(-0.08, 0.3, -0.05), V(-0.16, 0.44, -0.05), 0.008),
        ]),
        black: fuse([
          ...wheel(back),
          ...wheel(front),
          [new THREE.SphereGeometry(0.1, 12, 8).scale(1.35, 0.35, 0.75), -0.27, 0.95, 0],
          rod(V(0.16, 0.98, 0.26), V(0.07, 0.97, 0.26), 0.017),
          rod(V(0.16, 0.98, -0.26), V(0.07, 0.97, -0.26), 0.017),
          [box(0.09, 0.016, 0.06), 0, 0.15, 0.085],
          [box(0.09, 0.016, 0.06), -0.16, 0.45, -0.085],
        ]),
        basket: fuse([
          [box(0.3, 0.02, 0.24), 0.6, 0.82, 0],
          [box(0.3, 0.17, 0.012), 0.6, 0.91, 0.12],
          [box(0.3, 0.17, 0.012), 0.6, 0.91, -0.12],
          [box(0.012, 0.17, 0.24), 0.45, 0.91, 0],
          [box(0.012, 0.17, 0.24), 0.75, 0.91, 0],
        ]),
      };
    }, []),
  );
  return (
    <group position={at} rotation={[-0.09, turn, 0]}>
      <mesh geometry={g.frame} material={outdoorPaint(color, 0.35, 0.2)} castShadow />
      <mesh geometry={g.metal} material={outdoorPaint("#b9bdbd", 0.3, 0.9)} castShadow />
      <mesh geometry={g.black} material={outdoorPaint("#17191a", 0.7)} castShadow />
      <mesh geometry={g.basket} material={outdoorPaint("#8d6a45", 0.9)} castShadow />
    </group>
  );
}

/** The bike of a shop that delivers, with an insulated box in the shop's colour on the back. */
export function DeliveryBike({ at, color }: { at: [number, number, number]; color: string }) {
  const g = useRelease(
    useMemo(
      () => ({
        box: fuse([[box(0.46, 0.42, 0.44, 0.03), -0.56, 0.98, 0]]),
        trim: fuse([
          [box(0.47, 0.03, 0.45, 0.012), -0.56, 1.1, 0],
          [box(0.4, 0.025, 0.2, 0.006), -0.55, 0.76, 0],
          [box(0.3, 0.07, 0.006), -0.56, 0.95, 0.222],
          [box(0.3, 0.07, 0.006), -0.56, 0.95, -0.222],
        ]),
      }),
      [],
    ),
  );
  return (
    <group>
      <Bicycle at={at} color="#2b2f31" />
      <group position={at} rotation={[-0.09, 0, 0]}>
        <mesh geometry={g.box} material={outdoorPaint(color, 0.6)} castShadow />
        <mesh geometry={g.trim} material={outdoorPaint("#e9e6dc", 0.7)} />
      </group>
    </group>
  );
}
