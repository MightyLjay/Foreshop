/**
 * Scores the engine against real sales it has not seen, next to three simple guesses.
 * Run with: pnpm accuracy. Writes data/accuracy.json and docs/ACCURACY.md.
 * Settings were fixed before looking at the scores. Bad results are reported too.
 */
import fs from "node:fs";
import {
  addDays,
  customersPerDay,
  drawAssumptions,
  drawCustomers,
  fitBusiness,
  hash,
  learnPriceSensitivity,
  quantile,
  reachAt,
  runDay,
  TYPICAL_PRICE_SENSITIVITY,
  weekdayOf,
  type Sale,
  type Weekday,
} from "../src/engine";

const read = (file: string) =>
  fs
    .readFileSync(file, "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(","));
const coffee: Sale[] = read("data/coffee-sales.csv").map(([date, hour, product, price]) => ({
  date: date!,
  hour: +hour!,
  product: product!,
  price: +price!,
}));
const bakery: Sale[] = read("data/bakery-visits.csv").map(([date, hour, ticket, product]) => ({
  date: date!,
  hour: +hour!,
  ticket: ticket!,
  product: product!,
  price: 1,
}));

const HORIZON = 28;
const MIN_HISTORY = 70;
const FUTURES = 200;
/** Days in the plain average. It is the strongest simple guess we found, so it is the one to beat. */
const RECENT = 56;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pct = (x: number) => Math.round(x * 1000) / 10;

interface Window {
  from: string;
  to: string;
  actual: number;
  engine: number;
  low: number;
  high: number;
  repeatLastMonth: number;
  recentAverage: number;
  longAverage: number;
  inRange: boolean;
  days: { date: string; actual: number; engine: number }[];
}

function forecast(sales: Sale[], staff: number) {
  const daily = customersPerDay(sales);
  const dates = [...daily.keys()];
  const windows: Window[] = [];
  for (
    let start = addDays(dates[0]!, MIN_HISTORY);
    addDays(start, HORIZON - 1) <= dates.at(-1)!;
    start = addDays(start, HORIZON)
  ) {
    const past = sales.filter((s) => s.date < start);
    const end = addDays(start, HORIZON - 1);
    // Only days the shop traded are scored: holidays it closed for were known in advance.
    const target = dates.filter((d) => d >= start && d <= end);
    const { business, demand } = fitBusiness(past, {
      name: "test",
      kind: "test",
      currency: "",
      staff: { count: staff, wagePerHour: 0, title: "staff" },
      serveSeconds: 45,
    });

    const perDay = target.map(() => 0);
    const totals: number[] = [];
    for (let f = 0; f < FUTURES; f++) {
      const a = drawAssumptions(hash(77, f), { demand: demand.drift, price: 0.5, patience: 0.25, unseen: 0.5 });
      let total = 0;
      target.forEach((date, i) => {
        const day = weekdayOf(date) as Weekday;
        const served = runDay(
          business,
          business,
          day,
          drawCustomers(business, day, hash(hash(77, f), i), a, 1),
          a,
        ).served;
        perDay[i]! += served / FUTURES;
        total += served;
      });
      totals.push(total);
    }
    totals.sort((x, y) => x - y);
    const pastDaily = customersPerDay(past);
    const pastDates = [...pastDaily.keys()];
    const recent = pastDates.filter((d) => d >= addDays(start, -HORIZON)).map((d) => pastDaily.get(d)!);
    const avg = (xs: number[]) => sum(xs) / xs.length;
    const actual = sum(target.map((d) => daily.get(d)!));
    const low = quantile(totals, 0.1);
    const high = quantile(totals, 0.9);
    windows.push({
      from: start,
      to: end,
      actual,
      engine: Math.round(quantile(totals, 0.5)),
      low: Math.round(low),
      high: Math.round(high),
      repeatLastMonth: Math.round(avg(recent) * target.length),
      recentAverage: Math.round(
        avg(pastDates.filter((d) => d >= addDays(start, -RECENT)).map((d) => pastDaily.get(d)!)) * target.length,
      ),
      longAverage: Math.round(avg([...pastDaily.values()]) * target.length),
      inRange: actual >= low && actual <= high,
      days: target.map((date, i) => ({ date, actual: daily.get(date)!, engine: Math.round(perDay[i]! * 10) / 10 })),
    });
  }
  const error = (k: "engine" | "repeatLastMonth" | "recentAverage" | "longAverage") =>
    pct(sum(windows.map((w) => Math.abs(w[k] - w.actual) / w.actual)) / windows.length);
  const allDays = windows.flatMap((w) => w.days);
  return {
    windows,
    monthError: {
      engine: error("engine"),
      repeatLastMonth: error("repeatLastMonth"),
      recentAverage: error("recentAverage"),
      longAverage: error("longAverage"),
    },
    dayError: Math.round((sum(allDays.map((d) => Math.abs(d.engine - d.actual))) / allDays.length) * 10) / 10,
    averageDay: Math.round((sum(allDays.map((d) => d.actual)) / allDays.length) * 10) / 10,
    inRange: windows.filter((w) => w.inRange).length,
  };
}

/** Two days on which the coffee seller really changed every price at once. */
const PRICE_CHANGES = [
  { label: "Price cut, July 2024", date: "2024-07-07" },
  { label: "Price rise, September 2024", date: "2024-09-28" },
];

function priceTests() {
  const daily = customersPerDay(coffee);
  const perDay = (from: string, to: string) => {
    const xs = [...daily].filter(([d]) => d >= from && d <= to).map(([, n]) => n);
    return (sum(xs) / (Date.parse(to) - Date.parse(from) + 864e5)) * 864e5;
  };
  // Compare like with like: price change of the same drink, weighted by how much it sells.
  const priceRatio = (date: string) => {
    const before = coffee.filter((s) => s.date < date && s.date >= addDays(date, -28));
    const after = coffee.filter((s) => s.date >= date && s.date < addDays(date, 28));
    const mid = (rows: Sale[]) => {
      const xs = rows.map((r) => r.price).sort((a, b) => a - b);
      return xs[Math.floor(xs.length / 2)]!;
    };
    let total = 0,
      n = 0;
    for (const p of new Set(before.map((s) => s.product))) {
      const x = before.filter((s) => s.product === p),
        y = after.filter((s) => s.product === p);
      if (x.length < 3 || y.length < 3) continue;
      total += (mid(y) / mid(x)) * x.length;
      n += x.length;
    }
    return total / n;
  };
  let belief = { mean: TYPICAL_PRICE_SENSITIVITY, spread: 0.4 };
  return PRICE_CHANGES.map(({ label, date }) => {
    const ratio = priceRatio(date);
    const noise = fitBusiness(
      coffee.filter((s) => s.date < date),
      { name: "t", kind: "t", currency: "" },
    ).demand.drift;
    const before = perDay(addDays(date, -28), addDays(date, -1));
    const after = perDay(date, addDays(date, 27));
    const at = (z: number) => reachAt(ratio, Math.max(0, belief.mean + z * belief.spread));
    const ends = [at(-1.28), at(1.28)].map((r) => r - 1);
    const swing = 1.28 * noise;
    const result = {
      label,
      date,
      priceChange: pct(ratio - 1),
      believed: Math.round(belief.mean * 100) / 100,
      predicted: pct(at(0) - 1),
      low: pct(Math.min(...ends) - swing),
      high: pct(Math.max(...ends) + swing),
      actual: pct(after / before - 1),
      normalSwing: pct(noise),
      cupsBefore: Math.round(before * 10) / 10,
      cupsAfter: Math.round(after * 10) / 10,
      rightDirection: Math.sign(at(0) - 1) === Math.sign(after / before - 1),
    };
    belief = learnPriceSensitivity(belief, ratio, after / before, noise);
    return { ...result, learned: Math.round(belief.mean * 100) / 100 };
  });
}

const result = { horizonDays: HORIZON, bakery: forecast(bakery, 2), coffee: forecast(coffee, 1), prices: priceTests() };
fs.writeFileSync("data/accuracy.json", JSON.stringify(result, null, 1) + "\n");

const table = (f: ReturnType<typeof forecast>) =>
  [
    "| Month tested | Real customers | Foreshop | Likely range | Average of the last 8 weeks | Repeat last month | Long-run average |",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...f.windows.map(
      (w) =>
        `| ${w.from} to ${w.to} | ${w.actual} | ${w.engine} | ${w.low}–${w.high}${w.inRange ? "" : " (missed)"} | ${w.recentAverage} | ${w.repeatLastMonth} | ${w.longAverage} |`,
    ),
    `| **Average error** | | **${f.monthError.engine}%** | ${f.inRange} of ${f.windows.length} in range | ${f.monthError.recentAverage}% | ${f.monthError.repeatLastMonth}% | ${f.monthError.longAverage}% |`,
  ].join("\n");
fs.writeFileSync(
  "docs/ACCURACY.md",
  `# Accuracy

Generated by \`pnpm accuracy\`. Each month was hidden from the engine, predicted, then compared with what really happened.

## Predicting next month's customers

**A bakery in Edinburgh** (${result.bakery.windows.length} hidden months)

${table(result.bakery)}

**A coffee seller in Ukraine** (${result.coffee.windows.length} hidden months)

${table(result.coffee)}

## Predicting a real price change

| What happened | Price | Predicted change in sales | Real change in sales | Right direction? |
|---|---:|---:|---:|---|
${result.prices.map((p) => `| ${p.label} | ${p.priceChange}% | ${p.predicted}% (range ${p.low}% to ${p.high}%) | ${p.actual}% | ${p.rightDirection ? "Yes" : "No"} |`).join("\n")}

Sales at this seller normally swing about ${result.prices.map((p) => p.normalSwing + "%").join(" and ")} from one month to the next without any price change, so two events cannot prove or disprove the price model.
`,
);
for (const k of ["bakery", "coffee"] as const) {
  const f = result[k];
  console.log(
    k,
    f.monthError,
    "in range",
    f.inRange,
    "/",
    f.windows.length,
    "daily miss",
    f.dayError,
    "of",
    f.averageDay,
  );
  for (const w of f.windows)
    console.log(
      "  ",
      w.from,
      "actual",
      w.actual,
      "engine",
      w.engine,
      `[${w.low}-${w.high}]`,
      "repeat",
      w.repeatLastMonth,
      "avg",
      w.longAverage,
    );
}
console.table(result.prices);
