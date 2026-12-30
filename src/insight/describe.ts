import { WEEKDAY_NAMES, type Business, type Change, type Weekday } from "@/engine";
import { money, price } from "./money";

export const hourName = (h: number) => {
  const m = Math.round((h % 1) * 60),
    x = Math.floor(h) % 24;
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

/** "students" as it reads in a sentence. */
export const groupName = (group: string) => (group === "loyalty" ? "loyalty card holders" : group);

function describeOffer(b: Business, c: Extract<Change, { type: "offer" }>): string {
  const name = b.products.find((p) => p.id === c.product)?.name ?? c.product;
  const thing = c.product === "all" ? "everything" : name,
    n = Math.abs(c.percent);
  const main = c.twoForOne
    ? `Two for one on ${thing}`
    : c.group
      ? c.percent < 0
        ? `Give ${groupName(c.group)} ${n}% off ${thing}`
        : `Charge ${groupName(c.group)} ${n}% more for ${thing}`
      : c.percent < 0
        ? `Take ${n}% off ${thing}`
        : `Raise ${c.product === "all" ? "all prices" : `the price of ${name}`} by ${n}%`;
  const when = [
    c.days && c.days.length < 7 ? ` on ${dayList(c.days)}` : "",
    c.from !== undefined && c.to !== undefined ? ` from ${hourName(c.from)} to ${hourName(c.to)}` : "",
  ].join("");
  return `${main}${when}${c.share !== undefined ? `, assuming they are ${Math.round(c.share * 100)}% of customers` : ""}`;
}

const CAUSE = {
  rival: ["A rival takes", "of your customers"],
  weather: ["Bad weather keeps", "of your customers away"],
  ads: ["Ads bring", "more customers"],
  event: ["An event nearby brings", "more customers"],
  other: ["", ""],
} as const;

export const whereIs = (walk: number) =>
  walk < 0.5 ? "next door" : walk < 1.5 ? "across the street" : `${Math.round(walk)} minutes away`;

function describeRival(b: Business, c: Extract<Change, { type: "rival" }>): string {
  const n = Math.abs(c.price),
    where = whereIs(c.walk),
    than = `${n}% ${c.price < 0 ? "cheaper" : "dearer"} than you`;
  const extras = [
    c.closes !== undefined ? `open until ${hourName(c.closes)}` : "",
    c.staff !== undefined ? `with ${c.staff} ${b.staff.title}${c.staff === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  const main =
    c.news === "opens"
      ? `A rival opens ${where}, ${c.price ? than : "with the same prices as you"}`
      : c.news === "prices" && c.price
        ? `The rival ${where} ${c.price < 0 ? "cuts" : "raises"} its prices by ${n}%`
        : `There is a rival ${where} ${c.price ? `that is ${than}` : "with the same prices as you"}`;
  return [main, ...extras].join(", ");
}

/** One change in plain words, checked against the real shop so it can show old and new values. */
export function describeChange(b: Business, c: Change): string {
  const named = (id: string) => b.products.find((p) => p.id === id);
  const what = (id: string) => (id === "all" ? "all prices" : `the price of ${named(id)?.name ?? id}`);
  switch (c.type) {
    case "price":
      return `${c.percent >= 0 ? "Raise" : "Cut"} ${what(c.product)} by ${Math.abs(c.percent)}%`;
    case "priceTo": {
      const p = named(c.product);
      return `Change ${what(c.product)} ${p ? `from ${price(p.price, b.currency)} ` : ""}to ${price(c.price, b.currency)}`;
    }
    case "hours":
      return `Open ${hourName(c.from)} to ${hourName(c.to)}, ${dayList(c.days)}`;
    case "close":
      return `Close on ${dayList(c.days).replace("every day", "all days")}`;
    case "staff":
      return `Have ${c.count} ${b.staff.title}${c.count === 1 ? "" : "s"} on shift instead of ${b.staff.count}`;
    case "stock":
      return `Prepare ${Math.abs(c.percent)}% ${c.percent >= 0 ? "more" : "less"} ${c.product === "all" ? "of everything" : (named(c.product)?.name ?? c.product)} each day`;
    case "staffOn":
      return `Have ${c.count} ${b.staff.title}${c.count === 1 ? "" : "s"} on ${dayList(c.days)} instead of ${b.staff.count}`;
    case "addProduct":
      return `Add ${c.name} at ${price(c.price, b.currency)}`;
    case "removeProduct":
      return `Stop selling ${named(c.product)?.name ?? c.product}`;
    case "offer":
      return describeOffer(b, c);
    case "visitors": {
      const [start, end] = CAUSE[c.because],
        n = Math.abs(c.percent);
      const expected = c.because === "rival" || c.because === "weather" ? c.percent < 0 : c.percent > 0;
      return start && expected ? `${start} ${n}% ${end}` : `${n}% ${c.percent < 0 ? "fewer" : "more"} customers come`;
    }
    case "spend":
      return `Spend ${price(c.amount, b.currency)} ${c.per === "once" ? "once" : `a ${c.per}`} on ${c.on}`;
    case "wage":
      return `Pay ${price(c.perHour, b.currency)} an hour instead of ${price(b.staff.wagePerHour, b.currency)}`;
    case "rent":
      return `Pay ${money(Math.abs(c.perWeek), b.currency)} a week ${c.perWeek < 0 ? "less" : "more"} in rent and bills`;
    case "unitCost":
      return `${c.product === "all" ? "Everything you sell" : `Each ${named(c.product)?.name ?? c.product}`} costs you ${Math.abs(c.percent)}% ${c.percent < 0 ? "less" : "more"} to make or buy`;
    case "seats":
      return `Have ${c.count} seat${c.count === 1 ? "" : "s"} instead of ${b.seats}`;
    case "speed":
      return `Serve every order ${c.percent}% faster`;
    case "delivery":
      return `Take delivery orders worth ${c.orders}% of today's customers, for a ${c.fee}% fee`;
    case "rival":
      return describeRival(b, c);
  }
}

export const describeAll = (b: Business, changes: Change[]) => changes.map((c) => describeChange(b, c)).join(". ");
