import type { Business, Change, Weekday } from "@/engine";

/** Where each slider stands. The percentages are steps from today, and the rest are new totals. */
export interface Levers {
  /** A product id, or "all". */
  product: string;
  percent: number;
  staff: number;
  /** The latest closing time of the week. */
  to: number;
  stock: number;
  seats: number;
  rent: number;
  wage: number;
  goods: number;
  visitors: number;
  /** Whether there is a rival next door, and what it charges compared with the owner. */
  rival: "none" | "there" | "opens";
  rivalPrice: number;
}

export const closesAt = (b: Business) => Math.max(0, ...b.open.flatMap((h) => (h ? [h.to] : []))) || 17;

export const leversAtRest = (b: Business): Levers => ({
  product: "all",
  percent: 0,
  staff: b.staff.count,
  to: closesAt(b),
  stock: 0,
  seats: b.seats,
  rent: 0,
  wage: 0,
  goods: 0,
  visitors: 0,
  rival: "none",
  rivalPrice: 0,
});

/** The decision the sliders describe. */
export function leverChanges(b: Business, v: Levers): Change[] {
  const changes: Change[] = [],
    latest = closesAt(b);
  if (v.percent) changes.push({ type: "price", product: v.product, percent: v.percent });
  if (v.staff !== b.staff.count) changes.push({ type: "staff", count: v.staff });
  // Closing earlier leaves days that already end sooner alone, and closing later never shortens one.
  if (v.to !== latest) {
    const groups = new Map<string, Extract<Change, { type: "hours" }>>();
    b.open.forEach((h, d) => {
      if (!h) return;
      const end = Math.max(h.from + 1, v.to < latest ? Math.min(h.to, v.to) : Math.max(h.to, v.to));
      if (end === h.to) return;
      const key = `${h.from}-${end}`,
        g = groups.get(key) ?? { type: "hours" as const, days: [], from: h.from, to: end };
      g.days.push(d as Weekday);
      groups.set(key, g);
    });
    changes.push(...groups.values());
  }
  if (v.stock) changes.push({ type: "stock", product: "all", percent: v.stock });
  if (v.seats !== b.seats) changes.push({ type: "seats", count: v.seats });
  // A change to the bills is what is paid on top of today, not the new total.
  if (v.rent) changes.push({ type: "rent", perWeek: Math.round((b.fixedCostPerDay * 7 * v.rent) / 100) });
  if (v.wage) changes.push({ type: "wage", perHour: Math.round(b.staff.wagePerHour * (100 + v.wage)) / 100 });
  if (v.goods) changes.push({ type: "unitCost", product: "all", percent: v.goods });
  if (v.visitors) changes.push({ type: "visitors", percent: v.visitors, because: "other" });
  // A rival that is already there only matters when there is something for it to answer.
  if (v.rival === "opens" || (v.rival === "there" && changes.length))
    changes.unshift({ type: "rival", news: v.rival === "opens" ? "opens" : "none", price: v.rivalPrice, walk: 0 });
  return changes;
}
