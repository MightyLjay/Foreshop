"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { RivalDay, Weekday } from "@/engine";
import { clock } from "@/state/clock";
import { goTo, useShop, type Focus } from "@/state/shop";
import { needsOf } from "./Fetch";
import { BUBBLES, chosen, overlay, thoughts, type Standing } from "./overlay";
import { Front, Shop } from "./Shop";
import { Shutter } from "./Shutter";
import { Stage } from "./Stage";
import { Street } from "./Street";
import { usePlans } from "./usePlans";
import { paintLines, PAINT, row, rowFor, shopX, type Insets, type View } from "./views";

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
    const left = ((v.x + 1) / 2) * size.width,
      edge = wide / 2 + 8;
    if (seen)
      el.style.transform = `translate(${(wide ? Math.min(size.width - edge, Math.max(edge, left)) : left).toFixed(1)}px, ${(((1 - v.y) / 2) * size.height).toFixed(1)}px) translate(-50%, -100%)`;
  };
  useFrame(() => {
    for (const side of ["today", "change", "rival"] as const) {
      const x = shopX(width, side);
      place(overlay.tags[side], x, height + 0.42, 0.3);
      for (let i = 0; i < BUBBLES; i++) {
        const el = overlay.bubbles[side][i],
          t = thoughts[side].current[i];
        if (!el) continue;
        if (!t) {
          el.style.visibility = "hidden";
          continue;
        }
        if (el.textContent !== t.text) {
          el.textContent = t.text;
          widths.current.set(el, el.offsetWidth);
        }
        place(el, x + t.x, t.y, t.z, widths.current.get(el));
      }
    }
  });
  return null;
}

const FOUND = {
  today: (at: Standing | null) => {
    chosen.today = at;
  },
  change: (at: Standing | null) => {
    chosen.change = at;
  },
  rival: (at: Standing | null) => {
    chosen.rival = at;
  },
};

/** The rival's own shop. It rolls up its shutter when it is new, and changes its prices when it answers. */
function Rival({
  rival,
  weekday,
  still,
  ...rest
}: { rival: RivalDay; weekday: Weekday; still: boolean } & Pick<
  React.ComponentProps<typeof Shop>,
  "plan" | "onPick" | "pickedId" | "other"
>) {
  const { answer } = rival;
  const answered = () => answer !== null && clock.time >= answer.at;
  const [turned, setTurned] = useState(answered);
  const [open, setOpen] = useState(rival.news !== "opens" || still);
  useEffect(() => {
    const id = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(id);
  }, []);
  useFrame(() => {
    if (answered() !== turned) setTurned(!turned);
  });
  return (
    <>
      <Shop
        side="rival"
        business={turned && answer ? answer.shop : rival.shop}
        before={rival.shop}
        day={rival.day}
        weekday={weekday}
        thoughts={thoughts.rival}
        found={FOUND.rival}
        {...rest}
      />
      <Shutter plan={rest.plan} open={open} lines={OPENING} still={still} color={PAINT.rival} />
    </>
  );
}
const OPENING = ["Opening today"];

/** Takes the camera to a customer who was introduced at once, and again each time they stop somewhere else. */
function Follow({ width }: { width: number }) {
  const s = useRef<{
    who: object | null;
    focus: Focus;
    at: { x: number; z: number } | null;
    last: { x: number; z: number };
    still: number;
    missing: number;
  }>({ who: null, focus: "wide", at: null, last: { x: 0, z: 0 }, still: 0, missing: 0 });
  useFrame((_, dt) => {
    const { picked, focus, taken, look } = useShop.getState();
    const f = s.current;
    if (picked?.kind !== "customer" || !picked.follow) {
      f.who = null;
      return;
    }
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

interface Props {
  inset: Insets;
  view: View;
  still: boolean;
  drive: boolean;
  /** Painted on the shutter of the second shop while it is closed. */
  shutter?: string;
  paused?: boolean;
  onReady?: () => void;
  onTake?: () => void;
  onProgress?: (percent: number) => void;
  onSlow?: () => void;
  onLost?: () => void;
}

export function Scene({ inset, view, still, drive, shutter = "What would you change?", ...rest }: Props) {
  const lines = useMemo(() => paintLines(shutter), [shutter]);
  const { shop, changed, story, weekday, plans, others, choose, pickedOn } = usePlans();
  const needs = useMemo(() => needsOf(plans ? [plans.today, plans.change, plans.rival] : []), [plans]);
  const width = plans?.today.width ?? 8,
    rival = changed ? (story?.rival ?? null) : null,
    third = rival !== null;
  const places = useMemo(
    () => [shopX(width, "today"), shopX(width, "change"), ...(third ? [shopX(width, "rival")] : [])],
    [width, third],
  );
  useEffect(() => {
    Object.assign(row, rowFor(width, third));
  }, [width, third]);
  if (!shop || !plans) return null;

  const edge = width / 2 + 0.05,
    left = places[0]! - edge,
    right = places.at(-1)! + edge;
  return (
    <Stage view={view} left={left} right={right} needs={needs} inset={inset} still={still} drive={drive} {...rest}>
      <Street height={plans.today.height} left={left} right={right} shops={places} still={still} />
      {/* Each shop waits for its own new models, so the rest of the street stays in view. */}
      <Suspense fallback={null}>
        <group position={[places[0]!, 0, 0]}>
          <Shop
            side="today"
            business={shop.business}
            before={shop.business}
            plan={plans.today}
            day={story?.before ?? null}
            weekday={weekday}
            onPick={choose("today")}
            thoughts={thoughts.today}
            pickedId={pickedOn("today")}
            found={FOUND.today}
          />
        </group>
      </Suspense>
      <Suspense fallback={null}>
        <group position={[places[1]!, 0, 0]}>
          {changed ? (
            <Shop
              side="change"
              business={changed}
              before={shop.business}
              plan={plans.change}
              day={story?.after ?? null}
              weekday={weekday}
              onPick={choose("change")}
              thoughts={thoughts.change}
              pickedId={pickedOn("change")}
              found={FOUND.change}
              other={third ? others.change : undefined}
            />
          ) : (
            <Front plan={plans.change} side="change" name={shop.business.name} hours={null} />
          )}
          <Shutter plan={plans.change} open={changed !== null} lines={lines} still={still} />
        </group>
      </Suspense>
      {rival && (
        <Suspense fallback={null}>
          <group position={[places[2]!, 0, 0]}>
            <Rival
              rival={rival}
              plan={plans.rival}
              weekday={weekday}
              still={still}
              onPick={choose("rival")}
              pickedId={pickedOn("rival")}
              other={others.rival}
            />
          </group>
        </Suspense>
      )}
      <Follow width={width} />
      <Pins width={width} height={plans.today.height} />
    </Stage>
  );
}
