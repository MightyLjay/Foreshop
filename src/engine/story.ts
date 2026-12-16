import { drawCustomers, EXPECTED, reachCap, runDay, staffOn } from "./day";
import { hash } from "./random";
import { applyChanges } from "./scenario";
import type { Business, Change, DayResult, LeaveReason, Visit, Weekday } from "./types";
import { WEEKDAYS } from "./types";

export type Side = "today" | "change";
export type MomentKind = "queue" | LeaveReason | "gained" | "extraHours" | "staff" | "offer" | "seats";
export interface Moment {
  time: number;
  side: Side;
  kind: MomentKind;
  text: string;
  customer?: number;
}
export interface DayStory {
  weekday: Weekday;
  seed: number;
  before: DayResult;
  after: DayResult;
  moments: Moment[];
}

const TRIES = 14;

function oneDay(business: Business, changed: Business, day: Weekday, seed: number, keep = false) {
  const cap = Math.max(reachCap(business, EXPECTED), reachCap(changed, EXPECTED));
  const people = drawCustomers(business, day, seed, EXPECTED, cap);
  return {
    before: runDay(business, business, day, people, EXPECTED, keep),
    after: runDay(changed, business, day, people, EXPECTED, keep),
  };
}

/**
 * Picks the day the 3D shops act out. A random day could be a fluke, so this plays several and
 * keeps the one whose result is closest to the average. Without a chosen weekday, it uses the
 * one the decision affects most.
 */
export function typicalDay(business: Business, changes: Change[], weekday?: Weekday, seed = 7): DayStory {
  const changed = applyChanges(business, changes);
  const days = weekday === undefined ? WEEKDAYS.filter((d) => business.open[d] || changed.open[d]) : [weekday];
  let best = { day: days[0] ?? 1, effect: -1, seed, gap: Infinity };
  for (const day of days as Weekday[]) {
    const runs = Array.from({ length: TRIES }, (_, i) => {
      const s = hash(hash(seed, day), i);
      const r = oneDay(business, changed, day, s);
      return { s, profit: r.after.profit - r.before.profit, served: r.before.served };
    });
    const mean = (pick: (r: (typeof runs)[number]) => number) => runs.reduce((a, r) => a + pick(r), 0) / runs.length;
    const profit = mean((r) => r.profit),
      served = mean((r) => r.served);
    // With no effect on any day, the busiest one is the most interesting to watch.
    const effect = Math.abs(profit) + served * 0.001;
    if (effect <= best.effect) continue;
    const gap = (r: (typeof runs)[number]) =>
      Math.abs(r.profit - profit) / (Math.abs(profit) + 20) + Math.abs(r.served - served) / (served + 1);
    const typical = runs.reduce((a, r) => (gap(r) < gap(a) ? r : a));
    best = { day, effect, seed: typical.s, gap: gap(typical) };
  }
  const { before, after } = oneDay(business, changed, best.day as Weekday, best.seed, true);
  return {
    weekday: best.day as Weekday,
    seed: best.seed,
    before,
    after,
    moments: findMoments(business, changed, best.day as Weekday, before, after),
  };
}

/** Longest line of the day: how many people are waiting, and when. */
export function longestQueue(day: DayResult, from = 0, to = 86400): { length: number; time: number } {
  const events: [number, number][] = [];
  for (const v of day.visits) if (v.serveStart > v.arrive) events.push([v.arrive, 1], [v.serveStart, -1]);
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0,
    best = { length: 0, time: from };
  for (const [t, d] of events) {
    now += d;
    if (t >= from && t <= to && now > best.length) best = { length: now, time: t };
  }
  return best;
}

/** The moment when the most seats are taken. Whoever stays after being served is sitting. */
export function busiestSeats(day: DayResult, seats: number): { taken: number; time: number } {
  const sitting = day.visits.filter((v) => v.bought && v.leave > v.serveEnd);
  let best = { taken: 0, time: 0 };
  for (const v of sitting) {
    const taken = sitting.filter((w) => w.serveEnd <= v.serveEnd && v.serveEnd < w.leave).length;
    if (taken > best.taken) best = { taken: Math.min(seats, taken), time: v.serveEnd };
  }
  return best;
}

export const queueAt = (day: DayResult, t: number) =>
  day.visits.reduce((n, v) => n + (v.arrive <= t && t < v.serveStart ? 1 : 0), 0);

/** When a product ran out, or null if it lasted the day. */
export function soldOutAt(day: DayResult, productId: string, stock: number | null): number | null {
  if (stock === null) return null;
  let left = stock;
  const sales = day.visits.filter((v) => v.bought).sort((a, b) => a.serveStart - b.serveStart);
  for (const v of sales) for (const id of v.items) if (id === productId && --left <= 0) return v.serveStart;
  return null;
}

export const timeLabel = (seconds: number) => {
  const m = Math.round(seconds / 60),
    h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

const duration = (seconds: number) => {
  const m = Math.round(seconds / 300) * 5,
    h = Math.floor(m / 60),
    rest = m % 60;
  return [h ? `${h} hour${h > 1 ? "s" : ""}` : "", rest ? `${rest} minutes` : ""].filter(Boolean).join(" ");
};

/** Share of paid time that staff spend serving. */
export function staffBusy(shop: Business, weekday: Weekday, day: DayResult): number {
  const h = shop.open[weekday];
  if (!h) return 0;
  const work = day.visits.reduce((t, v) => t + (v.bought ? v.serveEnd - v.serveStart : 0), 0);
  return Math.min(1, work / ((h.to - h.from) * 3600 * staffOn(shop, weekday)));
}

const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/** The points in the day where the two shops part ways, in plain words. */
export function findMoments(
  business: Business,
  changed: Business,
  weekday: Weekday,
  before: DayResult,
  after: DayResult,
): Moment[] {
  const out: Moment[] = [];
  const days = { today: before, change: after } as const;
  const other = (s: Side): Side => (s === "today" ? "change" : "today");
  const where = (s: Side) => (s === "today" ? "today's shop" : "the changed shop");

  const q = { today: longestQueue(before), change: longestQueue(after) };
  for (const side of ["today", "change"] as const) {
    const here = q[side],
      there = queueAt(days[other(side)], here.time);
    if (here.length >= 3 && here.length - there >= 2) {
      out.push({
        time: here.time,
        side,
        kind: "queue",
        text: `${people(here.length)} waiting in ${where(side)}, ${there === 0 ? "nobody" : there} next door`,
      });
      break;
    }
  }

  for (const p of changed.products) {
    const old = business.products.find((x) => x.id === p.id);
    const a = old ? soldOutAt(before, p.id, old.dailyStock) : null;
    const b = soldOutAt(after, p.id, p.dailyStock);
    if (a === b || (a !== null && b !== null && Math.abs(a - b) < 1800)) continue;
    const apart = a !== null && b !== null ? `, ${duration(Math.abs(a - b))} before ` : "";
    if (a !== null && (b === null || a < b))
      out.push({
        time: a,
        side: "today",
        kind: "soldout",
        text: `${p.name} sells out in today's shop${b === null ? ", but lasts all day with the change" : `${apart}the changed one`}`,
      });
    else if (b !== null)
      out.push({
        time: b,
        side: "change",
        kind: "soldout",
        text: `${p.name} sells out in the changed shop${a === null ? ", but lasts all day in today's" : `${apart}today's`}`,
      });
  }

  const firstLoss = (side: Side, reason: LeaveReason) => {
    const twin = new Map(days[other(side)].visits.map((v) => [v.customer.id, v]));
    const lost = days[side].visits.filter((v) => !v.bought && v.reason === reason && twin.get(v.customer.id)?.bought);
    return { first: lost[0], count: lost.length };
  };
  const lines: Record<Exclude<LeaveReason, "soldout" | "away">, (n: number, s: Side) => string> = {
    price: (n, s) =>
      `The first customer leaves ${where(s)} over the price. ${n === 1 ? "Nobody else does" : `${n} will by closing time`}`,
    queue: (n, s) =>
      `The first customer gives up on the queue in ${where(s)}. ${n === 1 ? "Nobody else does" : `${n} will by closing time`}`,
    closed: (n, s) => `Someone finds ${where(s)} closed. It happens ${n === 1 ? "once" : `${n} times`} that day`,
    full: (n, s) =>
      `Every seat in ${where(s)} is taken, and someone leaves. ${n === 1 ? "Nobody else does" : `${n} will by closing time`}`,
    missing: (n) =>
      `A regular leaves because their favourite is gone. ${n === 1 ? "Nobody else does" : `${n} will by closing time`}`,
  };
  for (const side of ["change", "today"] as const) {
    for (const reason of ["price", "queue", "full", "closed", "missing"] as const) {
      const { first, count } = firstLoss(side, reason);
      const back = firstLoss(other(side), reason).count;
      if (first && count > back)
        out.push({
          time: first.arrive,
          side,
          kind: reason,
          text: lines[reason](count, side),
          customer: first.customer.id,
        });
    }
  }

  if (staffOn(business, weekday) !== staffOn(changed, weekday) && changed.open[weekday]) {
    const was = Math.round(staffBusy(business, weekday, before) * 100),
      is = Math.round(staffBusy(changed, weekday, after) * 100);
    const n = staffOn(changed, weekday),
      title = changed.staff.title + (n === 1 ? "" : "s");
    if (was !== is)
      out.push({
        time: (q.today.length ? q.today.time : 12 * 3600) + 600,
        side: "change",
        kind: "staff",
        text: `With ${n} ${title}, ${n === 1 ? "they are" : "each is"} busy ${is}% of the day. Today it is ${was}%`,
      });
  }

  if (changed.seats !== business.seats && business.seats > 0) {
    const b = busiestSeats(before, business.seats);
    if (b.taken > 0)
      out.push({
        time: b.time,
        side: "today",
        kind: "seats",
        text:
          b.taken >= business.seats
            ? `Every seat in today's shop is taken`
            : `The fullest it gets: ${b.taken} of ${business.seats} seats are taken in today's shop`,
      });
  }

  const offer = changed.offers?.find(
    (o) =>
      o.from !== undefined &&
      o.to !== undefined &&
      (!o.days || o.days.includes(weekday)) &&
      !business.offers?.includes(o),
  );
  if (offer?.from !== undefined && offer.to !== undefined && changed.open[weekday]) {
    const during = (day: DayResult) =>
      day.visits.filter((v) => v.bought && v.arrive >= offer.from! * 3600 && v.arrive < offer.to! * 3600).length;
    const is = during(after),
      was = during(before);
    out.push({
      time: Math.max(offer.from, changed.open[weekday]!.from) * 3600 + 60,
      side: "change",
      kind: "offer",
      text: `The offer starts. ${people(is)} buy${is === 1 ? "s" : ""} something before it ends, and ${was} in today's shop`,
    });
  }

  const gained = after.visits.filter((v) => v.bought && v.isNew);
  const draw = changed.products.find((p) => p.id === gained[0]?.wanted);
  const why = draw?.isNew
    ? `for the ${draw.name.toLowerCase()}`
    : changed.delivery
      ? "to collect a delivery order"
      : (changed.visitors?.change ?? 0) > 0
        ? "because more people know the shop"
        : "for the lower price";
  if (gained[0])
    out.push({
      time: gained[0].arrive,
      side: "change",
      kind: "gained",
      text: `The first new customer arrives ${why}. ${gained.length === 1 ? "They are the only one" : `${gained.length} come that day`}`,
      customer: gained[0].customer.id,
    });

  const old = business.open[weekday],
    now = changed.open[weekday];
  if (now && (!old || now.to > old.to || now.from < old.from)) {
    const extra = after.visits.filter(
      (v) => v.bought && (!old || v.arrive >= old.to * 3600 || v.arrive < old.from * 3600),
    );
    if (extra[0])
      out.push({
        time: extra[0].arrive,
        side: "change",
        kind: "extraHours",
        text: `Open while today's shop is closed. The extra hours bring ${people(extra.length)}`,
        customer: extra[0].customer.id,
      });
  }

  // One moment of each kind is enough, spaced so every one can be watched.
  const order: MomentKind[] = [
    "queue",
    "price",
    "offer",
    "gained",
    "full",
    "seats",
    "extraHours",
    "staff",
    "soldout",
    "closed",
    "missing",
    "away",
  ];
  out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const kept: Moment[] = [];
  for (const m of out) {
    if (kept.length >= 6 || kept.filter((k) => k.kind === m.kind).length >= (m.kind === "soldout" ? 2 : 1)) continue;
    if (kept.some((k) => Math.abs(k.time - m.time) < 240 && k.side === m.side)) continue;
    kept.push(m);
  }
  return kept.sort((a, b) => a.time - b.time);
}

/** Running totals up to a moment in the day, for the tills above each shop. */
export function tally(day: DayResult, t: number): { served: number; sales: number; left: number } {
  let served = 0,
    sales = 0,
    left = 0;
  for (const v of day.visits) {
    if (v.bought) {
      if (v.serveEnd <= t) {
        served++;
        sales += v.spent;
      }
    } else if (v.serveStart <= t) left++;
  }
  return { served, sales, left };
}

/** The same person in the other shop. This is what "same customers, two shops" means in practice. */
export const twinOf = (day: DayResult, v: Visit): Visit | undefined =>
  day.visits.find((x) => x.customer.id === v.customer.id);
