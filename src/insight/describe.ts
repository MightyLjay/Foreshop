import { WEEKDAY_NAMES, type Business, type Change, type Weekday } from "@/engine";
import { money } from "./money";

export const hourName = (h: number) => {
  const m = Math.round((h % 1) * 60), x = Math.floor(h) % 24;
  return `${x % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${x < 12 ? "am" : "pm"}`;
};

export function dayList(days: Weekday[]): string {
  const set = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (set.length === 7) return "every day";
  const order = set.map((d) => (d + 6) % 7);
  const run = order.every((d, i) => i === 0 || d === order[i - 1]! + 1);
  const name = (d: Weekday) => WEEKDAY_NAMES[d];
  if (set.length > 2 && run) return `${name(set[0]!)} to ${name(set.at(-1)!)}`;
  if (set.length === 1) return name(set[0]!);
  return `${set.slice(0, -1).map(name).join(", ")} and ${name(set.at(-1)!)}`;
}

/** One change in plain words, checked against the real shop so it can show old and new values. */
export function describeChange(b: Business, c: Change): string {
  const named = (id: string) => b.products.find((p) => p.id === id);
  const what = (id: string) => (id === "all" ? "all prices" : `the price of ${named(id)?.name ?? id}`);
  switch (c.type) {
    case "price": return `${c.percent >= 0 ? "Raise" : "Cut"} ${what(c.product)} by ${Math.abs(c.percent)}%`;
    case "priceTo": {
      const p = named(c.product);
      return `Change ${what(c.product)} ${p ? `from ${money(p.price, b.currency)} ` : ""}to ${money(c.price, b.currency)}`;
    }
    case "hours": return `Open ${hourName(c.from)} to ${hourName(c.to)}, ${dayList(c.days)}`;
    case "close": return `Close on ${dayList(c.days).replace("every day", "all days")}`;
    case "staff": return `Have ${c.count} ${b.staff.title}${c.count === 1 ? "" : "s"} on shift instead of ${b.staff.count}`;
    case "stock": return `Prepare ${Math.abs(c.percent)}% ${c.percent >= 0 ? "more" : "less"} ${c.product === "all" ? "of everything" : (named(c.product)?.name ?? c.product)} each day`;
    case "addProduct": return `Add ${c.name} at ${money(c.price, b.currency)}`;
    case "removeProduct": return `Stop selling ${named(c.product)?.name ?? c.product}`;
  }
}

export const describeAll = (b: Business, changes: Change[]) => changes.map((c) => describeChange(b, c)).join(". ");
