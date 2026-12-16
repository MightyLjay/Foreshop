import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { businessSchema } from "@/ask/business";
import { expectedServed, simulate } from "@/engine";
import { checkChanges } from "@/ask/schema";
import { ideas } from "@/insight";
import { changeCurrency, changeKind, draftFrom, draftFromText, draftSchema, toBusiness } from "@/insight/draft";
import { KINDS } from "@/insight/kinds";
import {
  applySales,
  guessColumns,
  kindFromProducts,
  parseCsv,
  readDate,
  readHour,
  readSales,
  type Table,
} from "@/insight/sales";
import { readNumber } from "@/insight/number";
import { buildPlan } from "@/scene/plan";

describe("ready-made shops", () => {
  it.each(KINDS.flatMap((k) => ["$", "₱", "¥"].map((c) => [k.label, c, k] as const)))(
    "%s in %s is valid, trades at its target and is believable",
    (_, currency, k) => {
      const d = draftFrom(k, currency);
      expect(draftSchema.safeParse(d).error).toBeUndefined();
      const b = toBusiness(d);
      expect(businessSchema.safeParse(b).error).toBeUndefined();
      const days = d.open.filter(Boolean).length;
      const served = expectedServed(b).reduce((x, y) => x + y, 0) / days;
      expect(served / d.customersPerDay).toBeGreaterThan(0.85);
      expect(served / d.customersPerDay).toBeLessThan(1.2);
      const week = simulate(b, { title: "", changes: [] }, { futures: 30 }).before;
      // A small shop keeps something, up to a quarter of its sales.
      expect(week.profit / week.revenue).toBeGreaterThan(0);
      expect(week.profit / week.revenue).toBeLessThan(0.25);
    },
  );
  it("gives every kind a floor plan with room for its staff and goods", () => {
    for (const k of KINDS)
      for (const staff of [1, 3, 6]) {
        const p = buildPlan(
          k.style,
          staff,
          k.seats,
          k.products.flatMap(([name, , , , , stock], index) => (stock ? [{ index, name }] : [])),
        );
        expect(p.stations).toHaveLength(staff);
        for (const g of p.goods) expect(k.products[g.product]).toBeDefined();
        for (const s of [...p.stations.flatMap((x) => [x.customer, x.staff]), ...p.seats, ...p.browse]) {
          expect(Math.abs(s.at[0])).toBeLessThan(p.width / 2);
          expect(s.at[1]).toBeGreaterThan(-p.depth);
        }
      }
  });
});

describe("a shop from a sentence", () => {
  const cases: [
    string,
    Partial<{
      kind: string;
      name: string;
      currency: string;
      staff: number;
      customers: number;
      from: number;
      to: number;
    }>,
  ][] = [
    [
      "A small bakery in Cebu called Pan de Luz, 3 staff, about 120 customers a day",
      { kind: "bakery", name: "Pan de Luz", currency: "₱", staff: 3, customers: 120 },
    ],
    [
      "barbershop in Manchester, just me, open 9am to 6pm",
      { kind: "barber", currency: "£", staff: 1, from: 9, to: 18 },
    ],
    ["I run a bookshop with a small café corner", { kind: "bookshop" }],
    ["sari-sari store", { kind: "sarisari", currency: "₱" }],
    ["milk tea place, two people, 11am-10pm", { kind: "bubbletea", staff: 2, from: 11, to: 22 }],
    ["We fix bicycles", { kind: "hardware" }],
    ["wine bar in Lisbon", { kind: "bar", currency: "€" }],
    ["something else entirely", { kind: "cafe" }],
  ];
  it.each(cases)("%s", (text, want) => {
    const d = draftFromText(text);
    expect(draftSchema.safeParse(d).error).toBeUndefined();
    if (want.kind) expect(d.kind).toBe(want.kind);
    if (want.name) expect(d.name).toBe(want.name);
    if (want.currency) expect(d.currency).toBe(want.currency);
    if (want.staff) expect(d.staff.count).toBe(want.staff);
    if (want.customers) expect(d.customersPerDay).toBe(want.customers);
    if (want.from) expect(d.open.find(Boolean)).toEqual({ from: want.from, to: want.to });
  });
  it("converts guessed prices with the currency and back", () => {
    const d = draftFrom(KINDS[0]!);
    const p = changeCurrency(d, "₱");
    expect(p.products[0]!.price).toBeGreaterThan(60);
    expect(changeCurrency(p, "$").products[0]!.price).toBeCloseTo(d.products[0]!.price, 0);
  });
});

describe("reading values", () => {
  it("reads dates in common styles", () => {
    for (const s of [
      "2025-03-04",
      "2025/3/4 10:20",
      "04/03/2025",
      "4 Mar 2025",
      "Mar 4, 2025",
      "Tuesday, March 4, 2025",
      "04.03.25",
      "4-Mar-25",
    ])
      expect(readDate(s, true), s).toBe("2025-03-04");
    expect(readDate("03/04/2025", false)).toBe("2025-03-04");
    expect(readDate(45720, true)).toBe("2025-03-04");
    for (const s of ["", "hello", "31/31/2025", "12.50", 7, null]) expect(readDate(s, true), String(s)).toBeNull();
  });
  it("reads times", () => {
    expect([
      readHour("14:32"),
      readHour("2:05 PM"),
      readHour("12:10 am"),
      readHour("2025-03-04T09:15:00"),
      readHour(0.5),
      readHour(45720.75),
      readHour("9"),
      readHour("lunch"),
    ]).toEqual([14, 14, 0, 9, 12, 18, 9, null]);
  });
  it("reads money", () => {
    expect([
      readNumber("$4.50"),
      readNumber("₱1,250.00"),
      readNumber("4,50 €"),
      readNumber("1.234,50"),
      readNumber("1,234"),
      readNumber("(3.00)"),
      readNumber("-3"),
      readNumber("free"),
    ]).toEqual([4.5, 1250, 4.5, 1234.5, 1234, -3, -3, null]);
  });
});

describe("a shop from sales", () => {
  const start = Date.UTC(2025, 2, 3);
  const make = (header: string[], row: (day: string, hour: number, i: number) => string[], days = 35) => {
    const out = [header.join(",")];
    for (let d = 0; d < days; d++) {
      const at = new Date(start + d * 864e5);
      if (at.getUTCDay() === 0) continue;
      for (let i = 0; i < (at.getUTCDay() === 6 ? 60 : 40); i++)
        out.push(
          row(at.toISOString().slice(0, 10), 8 + (i % 9), i)
            .map((c) => (c.includes(",") ? `"${c}"` : c))
            .join(","),
        );
    }
    return parseCsv(out.join("\r\n"));
  };
  const read = (t: Table) => {
    const r = readSales(t, guessColumns(t));
    if ("problem" in r) throw new Error(r.problem);
    return r;
  };

  it("finds columns in a till export and fits the week", () => {
    const t = make(["Order ID", "Date", "Time", "Item", "Qty", "Unit Price", "Total"], (d, h, i) => [
      String(Math.floor(i / 2)),
      d,
      `${h}:15`,
      i % 3 ? "Latte" : "Croissant, butter",
      "1",
      i % 3 ? "$4.50" : "$3.20",
      "0",
    ]);
    expect(guessColumns(t)).toEqual({ ticket: 0, date: 1, time: 2, product: 3, quantity: 4, price: 5, total: 6 });
    const r = read(t);
    expect(r).toMatchObject({ days: 30, hasTime: true, hasPrice: true });
    const d = applySales(draftFrom(KINDS[0]!), r);
    expect(draftSchema.safeParse(d).error).toBeUndefined();
    expect(d.products.map((p) => [p.name, p.price])).toEqual([
      ["Latte", 4.5],
      ["Croissant, butter", 3.2],
    ]);
    expect(d.open[0]).toBeNull();
    expect(d.open[1]).toEqual({ from: 8, to: 17 });
    expect(d.itemsPerVisit).toBeCloseTo(2, 1);
    expect(d.busiestDay).toBe(6);
    const served = expectedServed(toBusiness(d));
    expect(served[6]! / served[2]!).toBeGreaterThan(1.25);
    expect(served[2]! / 20).toBeGreaterThan(0.85);
    expect(served[2]! / 20).toBeLessThan(1.15);
  });
  it("tells day-first from month-first dates", () => {
    const swap = (d: string, f: boolean) => {
      const [y, m, x] = d.split("-");
      return f ? `${x}/${m}/${y}` : `${m}/${x}/${y}`;
    };
    for (const dayFirst of [true, false]) {
      const r = read(make(["date", "product", "amount"], (d) => [swap(d, dayFirst), "Haircut", "20"]));
      expect([r.from, r.to]).toEqual(["2025-03-03", "2025-04-05"]);
    }
  });
  it("works out unit prices from totals, and skips refunds and summary lines", () => {
    const t = make(["date", "product", "quantity", "amount"], (d) => [d, "Tea", "2", "5.00"]);
    const before = t.length;
    t.push(["2025-04-05", "Tea", "-1", "-2.50"], ["2025-04-05", "Total", "900", "4500"]);
    const r = read(t);
    expect(r.skipped).toBe(2);
    expect(r.sales).toHaveLength((before - 1) * 2);
    expect(new Set(r.sales.map((s) => s.price))).toEqual(new Set([2.5]));
  });
  it("survives titles above the headings, semicolons and quotes", () => {
    const t = parseCsv(
      "Sales report;;\n;;\nDate;Product name;Price\n" +
        Array.from(
          { length: 40 },
          (_, i) => `2025-03-${String((i % 28) + 1).padStart(2, "0")};"The ""Big"" One";4,50`,
        ).join("\n"),
    );
    const r = read(t);
    expect(r.sales[0]).toMatchObject({ product: 'The "Big" One', price: 4.5 });
  });
  it("explains what is missing", () => {
    expect(
      readSales(
        [
          ["a", "b"],
          ["x", "y"],
        ],
        {},
      ),
    ).toEqual({ problem: expect.stringMatching(/date/) });
    expect(
      readSales(
        [
          ["date", "item"],
          ["2025-01-01", "Tea"],
        ],
        { date: 0, product: 1 },
      ),
    ).toEqual({ problem: expect.stringMatching(/20 sales/) });
  });
  it("reads the two real sales files this project was tested on", () => {
    const bakery = read(parseCsv(fs.readFileSync("data/bakery-visits.csv", "utf8")));
    expect(bakery.hasPrice).toBe(false);
    expect(kindFromProducts([...new Set(bakery.sales.map((s) => s.product))])).toMatch(/bakery|cafe/);
    const coffee = read(parseCsv(fs.readFileSync("data/coffee-sales.csv", "utf8")));
    expect(kindFromProducts([...new Set(coffee.sales.map((s) => s.product))])).toBe("cafe");
    expect(coffee.hasTime && coffee.hasPrice).toBe(true);
    for (const r of [bakery, coffee])
      expect(businessSchema.safeParse(toBusiness(applySales(draftFrom(KINDS[0]!), r))).error).toBeUndefined();
  });
  it("sizes staff and bills to the sales instead of the kind of shop", () => {
    const r = read(parseCsv(fs.readFileSync("data/coffee-sales.csv", "utf8")));
    const d = applySales(draftFrom(KINDS[0]!), r);
    expect(d.staff.count).toBe(1);
    const week = simulate(toBusiness(d), { title: "", changes: [] }, { futures: 20 }).before;
    expect(week.profit / week.revenue).toBeGreaterThan(-0.05);
  });
  it("offers only opening hours a shop can have", () => {
    for (const k of KINDS) {
      const b = toBusiness(draftFrom(k));
      for (const i of ideas(b)) {
        expect(checkChanges(b, i.changes), i.question).toHaveProperty("changes");
        expect(i.question).not.toMatch(/(until|at) .* am$/);
      }
    }
  });
  it("notices the currency", () => {
    expect(read(make(["date", "product", "price"], (x) => [x, "Pandesal", "₱12.00"])).currency).toBe("₱");
  });
  it("does not open on a day with one stray sale in months", () => {
    const t = make(["date", "time", "product", "price"], (d, h) => [d, `${h}:00`, "Latte", "4"], 84);
    t.push(["2025-03-09", "11:00", "Latte", "4"]);
    const d = applySales(draftFrom(KINDS[0]!), read(t));
    expect(d.open[0]).toBeNull();
    expect(d.measured!.perDay[0]).toBe(0);
    expect(d.open.filter(Boolean)).toHaveLength(6);
  });
  it("reads a daily summary as items, not as one customer with sixty cakes", () => {
    const rows = ["date,product,quantity,amount"];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start + i * 864e5).toISOString().slice(0, 10);
      rows.push(`${d},Latte,120,480`, `${d},Muffin,60,180`);
    }
    const r = read(parseCsv(rows.join("\n")));
    expect(r.totals).toBe(true);
    const base = draftFrom(KINDS[0]!),
      d = applySales(base, r);
    expect(d.customersPerDay).toBeCloseTo(180 / base.itemsPerVisit, 0);
    expect(d.itemsPerVisit).toBe(base.itemsPerVisit);
    expect(d.products.map((p) => [p.name, p.price])).toEqual([
      ["Latte", 4],
      ["Muffin", 3],
    ]);
    // A receipt with a few of one item is still a receipt.
    expect(read(make(["date", "product", "quantity", "amount"], (x) => [x, "Tea", "2", "5.00"])).totals).toBe(false);
  });
  it("skips a refund written with a positive price and a negative total", () => {
    const t = make(["date", "product", "price", "total"], (d) => [d, "Tea", "2.50", "2.50"]);
    const n = t.length;
    t.push(["2025-04-05", "Tea", "2.50", "-2.50"]);
    expect(read(t).sales).toHaveLength(n - 1);
  });
  it("does not hire for a rush that only exists because the file has no times", () => {
    const withTimes = applySales(
      draftFrom(KINDS[0]!),
      read(make(["date", "time", "product", "price"], (d, h) => [d, `${h}:00`, "Latte", "4"])),
    );
    const without = applySales(
      draftFrom(KINDS[0]!),
      read(make(["date", "product", "price"], (d) => [d, "Latte", "4"])),
    );
    expect(without.staff.count).toBe(withTimes.staff.count);
  });
  it("changes guessed wages and bills with the currency, but never real prices", () => {
    const r = read(make(["date", "product", "price"], (x) => [x, "Wash", "20"]));
    const a = applySales(draftFrom(KINDS[0]!), r),
      b = changeCurrency(a, "₱");
    expect(b.products[0]!.price).toBe(20);
    expect(b.staff.wagePerHour / a.staff.wagePerHour).toBeGreaterThan(4);
    const guessed = applySales(draftFrom(KINDS[0]!), read(make(["date", "product"], (x) => [x, "Wash"])));
    expect(changeCurrency(guessed, "₱").products[0]!.price).toBeGreaterThan(guessed.products[0]!.price * 15);
  });
  it("sizes the staff again when the kind of shop is corrected", () => {
    const d = applySales(draftFrom(KINDS[0]!), read(make(["date", "product", "price"], (x) => [x, "Wash", "20"])));
    const salon = changeKind(d, "salon");
    const week = simulate(toBusiness(salon), { title: "", changes: [] }, { futures: 10 }).before;
    expect(week.profit / week.revenue).toBeGreaterThan(-0.1);
  });
  it("keeps real products when the kind of shop is corrected", () => {
    const d = applySales(draftFrom(KINDS[0]!), read(make(["date", "product", "price"], (x) => [x, "Wash", "20"])));
    expect(changeKind(d, "salon")).toMatchObject({ kind: "salon", products: [{ name: "Wash", price: 20 }] });
  });
});
