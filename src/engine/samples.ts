import { calibrate } from "./simulate";
import type { Business, OpenHours, Product } from "./types";

type P = [name: string, price: number, unitCost: number, share: number, serveSeconds: number, dailyStock?: number];
const products = (list: P[]): Product[] =>
  list.map(([name, price, unitCost, share, serveSeconds, stock]) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    price,
    refPrice: price,
    unitCost,
    share,
    serveSeconds,
    dailyStock: stock ?? null,
  }));

const week = (h: OpenHours, closed: number[] = []): (OpenHours | null)[] =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => (closed.includes(d) ? null : { ...h }));

const shape = (pairs: Record<number, number>) => {
  const s = Array.from({ length: 24 }, (_, h) => pairs[h] ?? 0);
  const sum = s.reduce((a, b) => a + b, 0);
  return s.map((v) => v / sum);
};

/** Raises each day's demand to what it would be with the shop open around the clock. */
function make(b: Omit<Business, "demand">, served: number[]): Business {
  const typical = served.filter((x) => x > 0).reduce((a, x) => a + x, 0) / served.filter((x) => x > 0).length;
  const demand = served.map((n, d) => {
    const h = b.open[d];
    if (!h) return typical * 0.8;
    const inside = b.hourShape.reduce((s, v, i) => s + (i + 0.5 > h.from && i + 0.5 < h.to ? v : 0), 0);
    return n / inside;
  });
  return calibrate({ ...b, demand }, served);
}

/**
 * The café's busy hours, weekday pattern and product mix follow the real Edinburgh bakery in
 * data/bakery-visits.csv. Prices, costs and wages are illustrative.
 */
export const cafe = make(
  {
    name: "Corner Café",
    kind: "cafe",
    currency: "$",
    products: products([
      ["Flat White", 4.2, 1.1, 27, 75],
      ["Filter Coffee", 3.2, 0.6, 20, 35],
      ["Tea", 2.8, 0.4, 13, 35],
      ["Sourdough Loaf", 5.5, 1.9, 12, 25, 62],
      ["Croissant", 3.4, 1.2, 12, 20, 70],
      ["Cake Slice", 4.8, 1.6, 9, 30, 52],
      ["Sandwich", 7.5, 2.9, 7, 85, 44],
    ]),
    hourShape: shape({
      6: 60,
      7: 170,
      8: 375,
      9: 1006,
      10: 1266,
      11: 1439,
      12: 1325,
      13: 1143,
      14: 1120,
      15: 920,
      16: 581,
      17: 330,
      18: 180,
      19: 90,
      20: 40,
    }),
    open: week({ from: 8, to: 17 }, [0]),
    staff: { count: 2, wagePerHour: 14, title: "barista" },
    orderSeconds: 40,
    itemsPerVisit: 2.1,
    patienceMinutes: 5,
    priceSensitivity: 1.2,
    switchChance: 0.45,
    fixedCostPerDay: 390,
    stayMinutes: 24,
    seats: 18,
  },
  [0, 178, 172, 162, 182, 214, 292],
);

export const grocery = make(
  {
    name: "Maple Street Grocery",
    kind: "grocery",
    currency: "$",
    products: products([
      ["Fresh Bread", 3.6, 1.7, 18, 12, 190],
      ["Milk", 2.4, 1.6, 20, 10],
      ["Fruit and Veg", 5.2, 3.1, 22, 24, 235],
      ["Snacks", 2.9, 1.6, 18, 10],
      ["Drinks", 2.2, 1.1, 20, 10],
      ["Ready Meal", 6.5, 3.8, 10, 14, 100],
    ]),
    hourShape: shape({
      6: 160,
      7: 420,
      8: 620,
      9: 560,
      10: 520,
      11: 560,
      12: 760,
      13: 640,
      14: 520,
      15: 600,
      16: 860,
      17: 1120,
      18: 1010,
      19: 640,
      20: 380,
      21: 220,
      22: 120,
    }),
    open: week({ from: 7, to: 20 }),
    staff: { count: 2, wagePerHour: 13, title: "cashier" },
    orderSeconds: 45,
    itemsPerVisit: 3.1,
    patienceMinutes: 6,
    priceSensitivity: 1.3,
    switchChance: 0.6,
    fixedCostPerDay: 620,
    stayMinutes: 0,
    seats: 0,
  },
  [270, 302, 288, 292, 306, 369, 385],
);

export const salon = make(
  {
    name: "Studio Nine Salon",
    kind: "salon",
    currency: "$",
    products: products([
      ["Haircut", 34, 3, 46, 2100],
      ["Wash and Style", 28, 4, 20, 1800],
      ["Colour", 78, 16, 14, 4500],
      ["Beard Trim", 16, 1.5, 20, 900],
    ]),
    hourShape: shape({
      8: 20,
      9: 70,
      10: 110,
      11: 120,
      12: 125,
      13: 100,
      14: 95,
      15: 100,
      16: 115,
      17: 120,
      18: 90,
      19: 50,
      20: 20,
    }),
    open: week({ from: 9, to: 18 }, [0, 1]),
    staff: { count: 3, wagePerHour: 19, title: "stylist" },
    orderSeconds: 120,
    itemsPerVisit: 1.15,
    patienceMinutes: 22,
    priceSensitivity: 0.9,
    switchChance: 0.25,
    fixedCostPerDay: 135,
    stayMinutes: 0,
    seats: 5,
  },
  [0, 0, 17, 18, 20, 25, 29],
);

export const SAMPLES: Record<string, Business> = { cafe, grocery, salon };
