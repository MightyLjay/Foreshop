import type { Business, Change, Weekday } from "@/engine";

export interface Idea { question: string; changes: Change[] }

/** Good first questions for this shop, built from what it sells and when it opens. */
export function ideas(b: Business): Idea[] {
  const open = b.open.flatMap((h, d) => (h ? [{ d: d as Weekday, ...h }] : []));
  const latest = open[0] ? Math.max(...open.map((h) => h.to)) : 17;
  const first = open[0]?.from ?? 9;
  const closed = b.open.findIndex((h) => !h);
  const stocked = b.products.filter((p) => p.dailyStock !== null).sort((x, y) => y.share - x.share)[0];
  const days = open.map((h) => h.d);
  const list: Idea[] = [
    { question: "Raise all prices by 10%", changes: [{ type: "price", product: "all", percent: 10 }] },
    { question: `Add one more ${b.staff.title}`, changes: [{ type: "staff", count: b.staff.count + 1 }] },
    { question: `Stay open until ${((latest + 2) % 12) || 12} pm`, changes: [{ type: "hours", days, from: first, to: Math.min(23, latest + 2) }] },
  ];
  if (b.staff.count > 1) list.push({ question: `Run with one ${b.staff.title} fewer`, changes: [{ type: "staff", count: b.staff.count - 1 }] });
  if (stocked) list.push({ question: `Prepare 30% more ${stocked.name.toLowerCase()}`, changes: [{ type: "stock", product: stocked.id, percent: 30 }] });
  if (closed >= 0) {
    const name = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][closed]!;
    list.push({ question: `Open on ${name} too`, changes: [{ type: "hours", days: [closed as Weekday], from: first, to: latest }] });
  }
  return list;
}
