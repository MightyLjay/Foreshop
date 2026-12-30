import { MAX_STAFF, WEEKDAY_NAMES, type Business, type Change, type Outcome, type Weekday } from "@/engine";
import { describeAll, hourName } from "./describe";
import { about, money, price } from "./money";
import { hoursFor, openDays } from "./suggest";

/** A question that asks for the best choice instead of naming one. Foreshop answers it by trying many. */
export type Goal = (
  | { find: "price"; product: string }
  | { find: "staff" }
  | { find: "hours" }
  | { find: "anything" }
  | { find: "compare"; list: { label: string; changes: Change[] }[] }
) & {
  /** What is already happening, such as a rival that opens. Every choice is tried in that situation. */
  given?: Change[];
};
export interface Option {
  label: string;
  changes: Change[];
  /** Absent while it is still being tried. */ result?: { low: number; likely: number; high: number; chance: number };
}

export const scoreOf = (o: Outcome): NonNullable<Option["result"]> => ({
  low: o.profitChange.low,
  likely: o.profitChange.likely,
  high: o.profitChange.high,
  chance: o.chanceBetter,
});

const signed = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n)}%`;
const many = (n: number, title: string) => `${n} ${title}${n === 1 ? "" : "s"}`;

/** The choices worth trying for a goal. An option without changes is the shop as it is today. */
export function optionsFor(b: Business, goal: Goal): Option[] {
  const { given } = goal;
  return given?.length
    ? choicesFor(b, goal).map((o) => (o.changes.length ? { ...o, changes: [...given, ...o.changes] } : o))
    : choicesFor(b, goal);
}
function choicesFor(b: Business, goal: Goal): Option[] {
  const open = openDays(b);
  switch (goal.find) {
    case "compare":
      return goal.list;
    case "price": {
      const p = b.products.find((x) => x.id === goal.product);
      const label = (n: number) =>
        p
          ? `${price(p.price * (1 + n / 100), b.currency)} (${n ? signed(n) : "today"})`
          : n
            ? `${signed(n)} on all prices`
            : "Today's prices";
      return [-15, -10, -5, 0, 5, 10, 15].map((n) => ({
        label: label(n),
        changes: n ? [{ type: "price", product: p?.id ?? "all", percent: n }] : [],
      }));
    }
    case "staff": {
      const now = b.staff.count;
      return [-2, -1, 0, 1, 2]
        .map((d) => now + d)
        .filter((n) => n >= 1 && n <= MAX_STAFF)
        .map((n) => ({
          label: `${many(n, b.staff.title)}${n === now ? " (today)" : ""}`,
          changes: n === now ? [] : [{ type: "staff", count: n }],
        }));
    }
    case "hours":
      return [{ label: "Today's hours", changes: [] }, ...hourOptions(b)];
    case "anything": {
      const best = [...b.products].sort((x, y) => y.share * y.price - x.share * x.price)[0];
      const busiest = [...open].sort((x, y) => (b.demand[y.d] ?? 0) - (b.demand[x.d] ?? 0))[0];
      const quiet = quietStretch(b);
      const list: Change[][] = [
        [{ type: "price", product: "all", percent: 5 }],
        [{ type: "price", product: "all", percent: -5 }],
        ...(best && b.products.length > 1 ? [[{ type: "price" as const, product: best.id, percent: 8 }]] : []),
        ...(b.staff.count < MAX_STAFF ? [[{ type: "staff" as const, count: b.staff.count + 1 }]] : []),
        ...(b.staff.count > 1 ? [[{ type: "staff" as const, count: b.staff.count - 1 }]] : []),
        ...(busiest && b.staff.count < MAX_STAFF
          ? [[{ type: "staffOn" as const, days: [busiest.d], count: b.staff.count + 1 }]]
          : []),
        ...(quiet ? [[{ type: "offer" as const, product: "all", percent: -20, ...quiet }]] : []),
        ...(b.products.some((p) => p.dailyStock !== null)
          ? [
              [{ type: "stock" as const, product: "all", percent: 20 }],
              [{ type: "stock" as const, product: "all", percent: -20 }],
            ]
          : []),
      ];
      return [...list.map((changes) => ({ label: describeAll(b, changes), changes })), ...hourOptions(b)];
    }
  }
}

function hourOptions(b: Business): Option[] {
  const open = openDays(b);
  if (!open.length) return [];
  const latest = Math.max(...open.map((h) => h.to)),
    first = Math.min(...open.map((h) => h.from));
  const list: Option[] = [];
  if (first >= 1)
    list.push({
      label: `Open at ${hourName(first - 1)}`,
      changes: hoursFor(open, (h) => ({ from: Math.min(h.from, first - 1), to: h.to })),
    });
  list.push({
    label: `Open at ${hourName(first + 1)}`,
    changes: hoursFor(
      open.filter((h) => h.from < first + 1 && h.to > first + 2),
      (h) => ({ from: first + 1, to: h.to }),
    ),
  });
  list.push({
    label: `Close at ${hourName(latest - 1)}`,
    changes: hoursFor(
      open.filter((h) => h.to > latest - 1 && h.from < latest - 2),
      (h) => ({ from: h.from, to: latest - 1 }),
    ),
  });
  if (latest <= 23)
    list.push({
      label: `Close at ${hourName(latest + 1)}`,
      changes: hoursFor(open, (h) => ({ from: h.from, to: Math.max(h.to, latest + 1) })),
    });
  const shut = b.open.flatMap((h, d) => (h ? [] : [d as Weekday]));
  for (const d of shut.slice(0, 2))
    list.push({
      label: `Open on ${WEEKDAY_NAMES[d]}s`,
      changes: [{ type: "hours", days: [d], from: first, to: latest }],
    });
  const slowest = [...open].sort((x, y) => (b.demand[x.d] ?? 0) - (b.demand[y.d] ?? 0))[0];
  if (open.length > 1 && slowest)
    list.push({ label: `Close on ${WEEKDAY_NAMES[slowest.d]}s`, changes: [{ type: "close", days: [slowest.d] }] });
  return list.filter((o) => o.changes.length);
}

/** The two quietest hours in a row, when a happy hour has the most room to help. */
export function quietStretch(b: Business): { from: number; to: number } | null {
  const open = openDays(b);
  if (!open.length) return null;
  const first = Math.ceil(Math.max(...open.map((h) => h.from))),
    last = Math.floor(Math.min(...open.map((h) => h.to)));
  if (last - first < 5) return null;
  const people = (h: number) => (b.hourShape[h] ?? 0) + (b.hourShape[h + 1] ?? 0);
  // Not the first or last hour, because an offer needs people around who could wait for it.
  let best = first + 1;
  for (let h = first + 1; h + 3 <= last; h++) if (people(h) < people(best)) best = h;
  return { from: best, to: best + 2 };
}

/** An option is only recommended when at least this share of futures agree that it helps. */
const SAFE = 0.8;
/** The option to look at first, and a plain sentence about it. */
export function verdictFor(options: Option[], currency: string): { pick: Option | null; text: string } {
  const tried = options.filter((o) => o.result && o.changes.length).sort((x, y) => y.result!.likely - x.result!.likely);
  const top = tried[0];
  const cash = (n: number) => money(about(Math.abs(n)), currency);
  if (!top || about(top.result!.likely) <= 0) return { pick: null, text: "Nothing here does better than today." };
  const safe = tried.find((o) => o.result!.chance >= SAFE && about(o.result!.likely) > 0);
  if (!safe)
    return {
      pick: null,
      text: `No safe choice here. “${top.label}” does best on average, but it could also cost ${cash(Math.min(0, top.result!.low))} a week.`,
    };
  const more = `about ${cash(safe.result!.likely)} more profit a week, and better in ${Math.round(safe.result!.chance * 100)}% of simulated futures`;
  if (safe === top) return { pick: safe, text: `“${safe.label}” is the strongest choice: ${more}.` };
  return {
    pick: safe,
    text: `“${safe.label}” is the safest gain: ${more}. “${top.label}” earns more on average, but could also cost ${cash(Math.min(0, top.result!.low))} a week.`,
  };
}

export function goalTitle(goal: Goal, b: Business): string {
  return goal.given?.some((c) => c.type === "rival") ? `${titleOf(goal, b)}, with the rival` : titleOf(goal, b);
}
function titleOf(goal: Goal, b: Business): string {
  switch (goal.find) {
    case "price": {
      const p = b.products.find((x) => x.id === goal.product);
      return p ? `Prices for ${p.name}` : "Prices, up and down";
    }
    case "staff":
      return `How many ${b.staff.title}s on shift`;
    case "hours":
      return "Opening hours";
    case "compare":
      return "Side by side";
    case "anything":
      return "What could earn more";
  }
}
