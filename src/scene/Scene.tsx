"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { staffOn, twinOf, type Business, type Side } from "@/engine";
import { clock } from "@/state/clock";
import { goTo, useShop, type Focus } from "@/state/shop";
import type { Actor } from "./crowd";
import { needsOf } from "./Fetch";
import { BUBBLES, chosen, overlay, thoughts, type Standing } from "./overlay";
import { buildPlan, seatsShown, type ShopStyle } from "./plan";
import { Front, Shop } from "./Shop";
import { Shutter } from "./Shutter";
import { Stage, type Insets, type View } from "./Stage";
import { Street } from "./Street";

const GAP = 0.35;
export const shopX = (width: number, side: Side) => (side === "today" ? -1 : 1) * (width / 2 + GAP);

/** Splits a question into at most three lines of similar length, so it can be painted large. */
export function paintLines(text: string): string[] {
  const words = text.trim().split(/\s+/);
  const rows = Math.min(3, words.length, Math.ceil(text.length / 16));
  const goal = text.length / rows;
  const lines: string[] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last === undefined || (last.length + w.length / 2 > goal && lines.length < rows)) lines.push(w);
    else lines[lines.length - 1] = `${last} ${w}`;
  }
  return lines;
}

/** Keeps page labels attached to points in the street. */
function Pins({ width, height }: { width: number; height: number }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  // Thoughts of people near the edge stay readable. Their width is measured once per text.
  const widths = useRef(new WeakMap<HTMLElement, number>());
  const place = (el: HTMLElement | null | undefined, x: number, y: number, z: number, wide = 0) => {
    if (!el) return;
    v.set(x, y, z).project(camera);
    const seen = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    el.style.visibility = seen ? "visible" : "hidden";
    const left = ((v.x + 1) / 2) * size.width, edge = wide / 2 + 8;
    if (seen) el.style.transform = `translate(${(wide ? Math.min(size.width - edge, Math.max(edge, left)) : left).toFixed(1)}px, ${(((1 - v.y) / 2) * size.height).toFixed(1)}px) translate(-50%, -100%)`;
  };
  useFrame(() => {
    for (const side of ["today", "change"] as const) {
      const x = shopX(width, side);
      place(overlay.tags[side], x, height + 0.42, 0.3);
      for (let i = 0; i < BUBBLES; i++) {
        const el = overlay.bubbles[side][i], t = thoughts[side].current[i];
        if (!el) continue;
        if (!t) { el.style.visibility = "hidden"; continue; }
        if (el.textContent !== t.text) { el.textContent = t.text; widths.current.set(el, el.offsetWidth); }
        place(el, x + t.x, t.y, t.z, widths.current.get(el));
      }
    }
  });
  return null;
}

const FOUND = { today: (at: Standing | null) => { chosen.today = at; }, change: (at: Standing | null) => { chosen.change = at; } };

/** Takes the camera to a customer who was introduced at once, and again each time they stop somewhere else. */
function Follow({ width }: { width: number }) {
  const s = useRef<{ who: object | null; focus: Focus; at: { x: number; z: number } | null; last: { x: number; z: number }; still: number; missing: number }>({ who: null, focus: "wide", at: null, last: { x: 0, z: 0 }, still: 0, missing: 0 });
  useFrame((_, dt) => {
    const { picked, focus, taken, look } = useShop.getState();
    const f = s.current;
    if (picked?.kind !== "customer" || !picked.follow) { f.who = null; return; }
    if (f.who !== picked) Object.assign(f, { who: picked, focus, at: null, still: 0, missing: 0 });
    // Choosing another view, or turning this one, ends the following.
    if (focus !== f.focus || taken) return;
    const now = chosen[picked.side];
    if (now?.id !== picked.visit.customer.id) {
      // With every seat taken they had already gone, so go back to when they came in.
      const was = f.missing;
      f.missing += dt;
      if (!f.at && clock.held && was < 0.4 && f.missing >= 0.4) goTo(picked.visit);
      return;
    }
    f.still = Math.hypot(now.x - f.last.x, now.z - f.last.z) < dt * 0.25 ? f.still + dt : 0;
    f.last = { x: now.x, z: now.z };
    if (f.at && (f.still < 0.35 || Math.hypot(now.x - f.at.x, now.z - f.at.z) < 0.7)) return;
    f.at = f.last;
    f.focus = { point: [shopX(width, picked.side) + now.x, 1.15, now.z] };
    look(f.focus);
  });
  return null;
}

export function Scene({ inset, view, still, drive, onReady, onTake, shutter = "What would you change?" }: { inset: Insets; view: View; still: boolean; drive: boolean; onReady?: () => void; onTake?: () => void; shutter?: string }) {
  const lines = useMemo(() => paintLines(shutter), [shutter]);
  const shop = useShop((s) => s.shop);
  const changed = useShop((s) => s.changed);
  const story = useShop((s) => s.story);
  const picked = useShop((s) => s.picked);
  const pick = useShop((s) => s.pick);
  const look = useShop((s) => s.look);

  const weekday = story?.weekday ?? 1;
  const plan = (b: Business | null | undefined, style: ShopStyle | undefined) =>
    b && style ? buildPlan(style, staffOn(b, weekday), seatsShown(shop?.business.seats ?? 0, b.seats), b.products.flatMap((p, i) => (p.dailyStock === null ? [] : [{ index: i, name: p.name }]))) : null;
  const here = useMemo(() => plan(shop?.business, shop?.style), [shop, weekday]);
  const next = useMemo(() => plan(changed ?? shop?.business, shop?.style), [shop, changed, weekday]);
  const plans = here && next ? { today: here, change: next } : null;
  const needs = useMemo(() => needsOf([here, next].filter((p) => p !== null)), [here, next]);
  const x = shopX(here?.width ?? 8, "today");
  const places = useMemo(() => [x, -x], [x]);
  if (!shop || !plans) return null;

  const span = plans.today.width * 2 + GAP * 2 + 0.1;
  const choose = (side: Side) => (who: Actor | number, at: [number, number]) => {
    if (!story) return;
    const day = side === "today" ? story.after : story.before;
    if (typeof who === "number") pick({ kind: "staff", side, index: who });
    else pick({ kind: "customer", side, visit: who.visit, twin: changed ? twinOf(day, who.visit) : undefined });
    look({ point: [shopX(plans.today.width, side) + at[0], 1.15, at[1]] });
  };
  const pickedOn = (side: Side) => (picked?.side !== side ? null : picked.kind === "staff" ? -1 - picked.index : picked.visit.customer.id);

  return (
    <Stage view={view} span={span} needs={needs} onReady={onReady} onTake={onTake} inset={inset} still={still} drive={drive}>
      <Street height={plans.today.height} span={span} shops={places} />
      {/* Each shop waits for its own new models, so the rest of the street stays in view. */}
      <Suspense fallback={null}><group position={[x, 0, 0]}>
        <Shop side="today" business={shop.business} before={shop.business} plan={plans.today} day={story?.before ?? null} weekday={weekday} onPick={choose("today")} thoughts={thoughts.today} pickedId={pickedOn("today")} found={FOUND.today} />
      </group></Suspense>
      <Suspense fallback={null}><group position={[-x, 0, 0]}>
        {changed
          ? <Shop side="change" business={changed} before={shop.business} plan={plans.change} day={story?.after ?? null} weekday={weekday} onPick={choose("change")} thoughts={thoughts.change} pickedId={pickedOn("change")} found={FOUND.change} />
          : <Front plan={plans.change} side="change" name={shop.business.name} hours={null} />}
        <Shutter plan={plans.change} open={changed !== null} lines={lines} still={still} />
      </group></Suspense>
      <Follow width={plans.today.width} />
      <Pins width={plans.today.width} height={plans.today.height} />
    </Stage>
  );
}
