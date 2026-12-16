import { hourName } from "./describe";
import type { Business, Change, Weekday } from "@/engine";

export type Open = { d: Weekday; from: number; to: number };
export const openDays = (b: Business): Open[] => b.open.flatMap((h, d) => (h ? [{ d: d as Weekday, ...h }] : []));
/** One change for each group of days that share the same new hours. */
export function hoursFor(open: Open[], to: (h: Open) => { from: number; to: number }): Change[] {
  const groups = new Map<string, Change & { type: "hours" }>();
  for (const h of open) {
    const n = to(h),
      key = `${n.from}-${n.to}`;
    const g = groups.get(key);
    if (g) g.days.push(h.d);
    else groups.set(key, { type: "hours", days: [h.d], ...n });
  }
  return [...groups.values()];
}

export interface Idea {
  question: string;
  changes: Change[];
}

/** Good first questions for this shop, built from what it sells and when it opens. Each one shows a different kind of decision. */
export function ideas(b: Business): Idea[] {
  const open = openDays(b);
  const latest = open[0] ? Math.max(...open.map((h) => h.to)) : 17;
  const first = open[0]?.from ?? 9;
  const closed = b.open.findIndex((h) => !h);
  const stocked = b.products.filter((p) => p.dailyStock !== null).sort((x, y) => y.share - x.share)[0];
  const quiet = open.length ? Math.min(...open.map((h) => h.to)) - 3 : 14;
  const list: Idea[] = [
    b.staff.count > 1
      ? { question: `Run with one ${b.staff.title} fewer`, changes: [{ type: "staff", count: b.staff.count - 1 }] }
      : { question: `Add one more ${b.staff.title}`, changes: [{ type: "staff", count: 2 }] },
    { question: "Raise all prices by 10%", changes: [{ type: "price", product: "all", percent: 10 }] },
    {
      question: "A rival opens nearby and takes 15% of my customers",
      changes: [{ type: "visitors", percent: -15, because: "rival" }],
    },
    {
      question: `Happy hour, 20% off from ${hourName(quiet)} to ${hourName(quiet + 2)}`,
      changes: [{ type: "offer", product: "all", percent: -20, from: quiet, to: quiet + 2 }],
    },
  ];
  // Late closers are offered an earlier start instead of hours past midnight.
  if (latest <= 21)
    list.push({
      question: `Stay open until ${hourName(latest + 2)}`,
      changes: hoursFor(open, (h) => ({ from: h.from, to: Math.max(h.to, latest + 2) })),
    });
  else
    list.push({
      question: `Close at ${hourName(latest - 2)}`,
      changes: hoursFor(open, (h) => ({ from: h.from, to: Math.min(h.to, latest - 2) })),
    });
  if (closed >= 0) {
    const name = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][closed]!;
    list.push({
      question: `Open on ${name} too`,
      changes: [{ type: "hours", days: [closed as Weekday], from: first, to: latest }],
    });
  }
  if (stocked)
    list.push({
      question: `Prepare 30% more ${stocked.name.toLowerCase()}`,
      changes: [{ type: "stock", product: stocked.id, percent: 30 }],
    });
  return list;
}
