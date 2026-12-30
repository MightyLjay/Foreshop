"use client";
import { useEffect, useMemo, useRef } from "react";
import { staffOn, type Place } from "@/engine";
import { stockLeft } from "@/scene/crowd";
import { drawGround, drawPeople, drawShop, drawShut } from "@/scene/floor";
import { BUBBLES, overlay } from "@/scene/overlay";
import { usePlans } from "@/scene/usePlans";
import { PAINT, paintLines, shopX, type Insets, type View } from "@/scene/views";
import { makeCrowd, type Body } from "@/scene/walk";
import { clock, dusk, tick } from "@/state/clock";

const SIDES = ["today", "change", "rival"] as const;
/** Metres from one end of the shops to the other, with a little air. */
const STREET = { two: 18.6, three: 27.7 };
/** Pixels kept free above the shops for their labels. */
const LABEL = 44;

/** The street seen from above. It stands in while the 3D street loads, and for devices that cannot show it. */
export function FloorPlan({
  view,
  inset,
  still,
  shutter = "What would you change?",
  labels = true,
}: {
  view: View;
  inset: Insets;
  still: boolean;
  shutter?: string;
  /** Off while the 3D street takes over, so only one of them moves the labels. */
  labels?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const eye = useRef<{ x: number; z: number; scale: number; cx: number; cy: number } | null>(null);
  const seen = useRef<Record<Place, Body[]>>({ today: [], change: [], rival: [] });
  const { shop, changed, story, weekday, plans, others, choose, pickedOn } = usePlans();
  const lines = useMemo(() => paintLines(shutter), [shutter]);
  const crowds = useMemo(() => {
    if (!shop || !story || !plans) return null;
    const { business } = shop,
      { rival } = story;
    return {
      today: makeCrowd(story.before, plans.today, staffOn(business, weekday), business.open[weekday] ?? null),
      change: changed
        ? makeCrowd(
            story.after,
            plans.change,
            staffOn(changed, weekday),
            changed.open[weekday] ?? null,
            rival ? others.change : undefined,
          )
        : null,
      rival: rival
        ? makeCrowd(
            rival.day,
            plans.rival,
            staffOn(rival.shop, weekday),
            (rival.answer?.shop ?? rival.shop).open[weekday] ?? null,
            others.rival,
          )
        : null,
    };
  }, [shop, changed, story, weekday, plans, others]);
  const chosen = { today: pickedOn("today"), change: pickedOn("change"), rival: pickedOn("rival") };
  const latest = useRef({ view, inset, still, labels, chosen });
  useEffect(() => {
    latest.current = { view, inset, still, labels, chosen };
  });

  useEffect(() => {
    const el = ref.current,
      c = el?.getContext("2d");
    if (!el || !c || !plans || !shop) return;
    let frame = 0,
      last = performance.now();
    const rival = changed ? story?.rival : undefined;
    const day = { today: story?.before, change: story?.after, rival: rival?.day };
    const width = plans.today.width,
      street = rival ? STREET.three : STREET.two,
      middle = rival ? shopX(width, "change") : 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const now = performance.now(),
        dt = (now - last) / 1000;
      last = now;
      tick();
      const { view, inset, still, labels, chosen } = latest.current;
      const W = el.clientWidth,
        H = el.clientHeight,
        dpr = Math.min(2, window.devicePixelRatio);
      if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) {
        el.width = Math.round(W * dpr);
        el.height = Math.round(H * dpr);
      }

      // The same request that moves the 3D camera decides what fits here.
      const close = view.span < 8,
        roomW = Math.max(120, W - inset.left - inset.right),
        roomH = Math.max(120, H - inset.top - inset.bottom);
      const scale = Math.min(roomW / Math.min(view.span, street), (roomH - LABEL) / (close ? 5 : 12.2));
      // Never slides further than needed to see the chosen shop, so both stay in view when there is room.
      const slack = Math.max(0, (street - roomW / scale) / 2);
      const want = {
        x: Math.max(middle - slack, Math.min(middle + slack, view.target[0])),
        z: close ? view.target[2] : -1.8,
        scale,
        cx: inset.left + roomW / 2,
        cy: inset.top + LABEL + (roomH - LABEL) / 2,
      };
      const e = (eye.current ??= { ...want }),
        k = still ? 1 : 1 - Math.exp(-dt * 4.5);
      for (const key of ["x", "z", "scale", "cx", "cy"] as const) e[key] += (want[key] - e[key]) * k;
      const at = (x: number, z: number) => [e.cx + (x - e.x) * e.scale, e.cy + (z - e.z) * e.scale] as const;

      c.setTransform(dpr * e.scale, 0, 0, dpr * e.scale, dpr * (e.cx - e.x * e.scale), dpr * (e.cy - e.z * e.scale));
      const hour = clock.time / 3600,
        dark = dusk(hour);
      const left = e.x - e.cx / e.scale,
        right = left + W / e.scale,
        top = e.z - e.cy / e.scale,
        bottom = top + H / e.scale;
      drawGround(c, left, right, top, bottom);
      if (dark > 0.01) {
        c.fillStyle = `rgb(20 30 54 / ${0.42 * dark})`;
        c.fillRect(left, top, right - left, bottom - top);
      }

      const business = {
        today: shop.business,
        change: changed,
        rival: rival?.answer && clock.time >= rival.answer.at ? rival.answer.shop : rival?.shop,
      };
      for (const side of SIDES) {
        if (side === "rival" && !rival) {
          seen.current.rival = [];
          continue;
        }
        const plan = plans[side],
          b = business[side],
          d = day[side],
          x = shopX(plan.width, side);
        c.save();
        c.translate(x, 0);
        if (!b) drawShut(c, plan, PAINT.change, lines);
        else {
          const h = b.open[weekday],
            open = Boolean(h && hour >= h.from && hour < h.to);
          drawShop(c, plan, {
            paint: PAINT[side],
            open,
            delivers: Boolean(b.delivery),
            left: (i) => {
              const p = b.products[i];
              return !p || p.dailyStock === null || !d
                ? 1
                : p.dailyStock > 0
                  ? stockLeft(d, p.id, p.dailyStock, clock.time)
                  : 0;
            },
          });
          if (!open) {
            c.fillStyle = "rgb(20 30 54 / .3)";
            c.fillRect(-plan.width / 2, -plan.depth, plan.width, plan.depth);
          }
        }
        const crowd = crowds?.[side],
          step = crowd?.step(dt, clock);
        seen.current[side] = step?.bodies ?? [];
        if (crowd && step) {
          const id = chosen[side];
          drawPeople(c, step.bodies, PAINT[side], id === null ? undefined : crowd.find(id));
        }
        c.restore();

        if (!labels) continue;
        const place = (label: HTMLElement | null | undefined, px: number, pz: number, wide = 0) => {
          if (!label) return;
          const [sx, sy] = at(px, pz),
            inside = sx > -60 && sx < W + 60 && sy > 0 && sy < H;
          label.style.visibility = inside ? "visible" : "hidden";
          const edge = wide / 2 + 8;
          label.style.transform = `translate(${(wide ? Math.min(W - edge, Math.max(edge, sx)) : sx).toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
        };
        place(overlay.tags[side], x, -plan.depth - 0.25);
        for (let i = 0; i < BUBBLES; i++) {
          const label = overlay.bubbles[side][i],
            t = step?.thoughts[i];
          if (!label) continue;
          if (!t) {
            label.style.visibility = "hidden";
            continue;
          }
          if (label.textContent !== t.text) label.textContent = t.text;
          place(label, x + t.x, t.z - 0.3, label.offsetWidth);
        }
      }
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [plans, crowds, shop, changed, story, weekday, lines]);

  /** The person nearest to the pointer, if there is one within reach. */
  const nearest = (ev: React.PointerEvent | React.MouseEvent) => {
    const e = eye.current,
      el = ref.current;
    if (!e || !el || !plans) return null;
    const r = el.getBoundingClientRect(),
      x = e.x + (ev.clientX - r.left - e.cx) / e.scale,
      z = e.z + (ev.clientY - r.top - e.cy) / e.scale;
    let best: { side: Place; body: Body } | null = null,
      reach = Math.max(0.45, 22 / e.scale);
    for (const side of SIDES)
      for (const body of seen.current[side]) {
        const d = Math.hypot(shopX(plans[side].width, side) + body.x - x, body.z - z);
        if (d < reach) {
          reach = d;
          best = { side, body };
        }
      }
    return best;
  };
  return (
    <canvas
      ref={ref}
      className="floorplan"
      role="img"
      aria-label="Floor plan of the street with the shops, seen from above"
      onPointerMove={(e) => {
        e.currentTarget.style.cursor = nearest(e) ? "pointer" : "";
      }}
      onClick={(e) => {
        const hit = nearest(e);
        if (hit) choose(hit.side)(hit.body.actor ?? hit.body.post, [hit.body.x, hit.body.z]);
      }}
    />
  );
}
