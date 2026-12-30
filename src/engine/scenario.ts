import { WEEKDAYS, type Business, type Change, type Offer, type OpenHours, type Product } from "./types";

export const slug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const round = (n: number) => Math.round(n * 100) / 100;
const crew = (n: number) => Math.max(1, Math.min(MAX_STAFF, Math.round(n)));

/** The most people on shift Foreshop can simulate. */
export const MAX_STAFF = 12;

/** Returns a new business with the changes applied. The original is never modified. */
export function applyChanges(business: Business, changes: Change[]): Business {
  const next: Business = {
    ...business,
    products: business.products.map((p) => ({ ...p })),
    open: business.open.map((h) => (h ? { ...h } : null)),
    staff: { ...business.staff, ...(business.staff.byDay ? { byDay: [...business.staff.byDay] } : {}) },
    ...(business.offers ? { offers: [...business.offers] } : {}),
  };
  const each = (id: string, fn: (p: Product) => void) => {
    for (const p of next.products) if (id === "all" || p.id === id) fn(p);
  };

  for (const c of changes) {
    switch (c.type) {
      case "price":
        each(c.product, (p) => (p.price = Math.max(0.01, round(p.price * (1 + c.percent / 100)))));
        break;
      case "priceTo":
        each(c.product, (p) => (p.price = Math.max(0.01, round(c.price))));
        break;
      case "hours":
        for (const d of c.days) next.open[d] = validHours(c.from, c.to);
        break;
      case "close":
        for (const d of c.days) next.open[d] = null;
        break;
      case "staff":
        next.staff.count = crew(c.count);
        delete next.staff.byDay;
        break;
      case "staffOn": {
        const byDay = next.staff.byDay ?? WEEKDAYS.map(() => next.staff.count);
        for (const d of c.days) byDay[d] = crew(c.count);
        next.staff.byDay = byDay;
        break;
      }
      case "stock":
        each(c.product, (p) => {
          if (p.dailyStock !== null) p.dailyStock = Math.max(0, Math.round(p.dailyStock * (1 + c.percent / 100)));
        });
        break;
      case "addProduct": {
        const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 1;
        const price = Math.max(0.01, round(c.price));
        next.products.push({
          id: uniqueId(slug(c.name) || "new-product", next.products),
          name: c.name,
          price,
          // With no history, assume it is about as popular as a typical product at a typical price.
          // Something dearer than that sells less, and something cheaper does not draw a crowd by itself.
          refPrice: Math.min(price, middle(next.products.map((p) => p.price))),
          unitCost: round(c.unitCost),
          share: middle(next.products.map((p) => p.share)),
          serveSeconds: middle(next.products.map((p) => p.serveSeconds)),
          dailyStock: null,
          isNew: true,
        });
        break;
      }
      case "removeProduct":
        if (next.products.length > 1) next.products = next.products.filter((p) => p.id !== c.product);
        break;
      case "offer": {
        const offer: Offer = { product: c.product, percent: c.percent };
        for (const key of ["days", "from", "to", "group", "share", "twoForOne"] as const)
          if (c[key] !== undefined) Object.assign(offer, { [key]: c[key] });
        next.offers = [...(next.offers ?? []), offer];
        break;
      }
      case "visitors":
        next.visitors = {
          change: (1 + (next.visitors?.change ?? 0)) * (1 + c.percent / 100) - 1,
          guessed: Boolean(c.guessed || next.visitors?.guessed),
        };
        break;
      case "spend":
        // A single payment is not part of an ordinary week. The result says how long it takes to earn back.
        if (c.per !== "once") next.fixedCostPerDay += c.per === "week" ? c.amount / 7 : (c.amount * 12) / 365;
        break;
      case "wage":
        next.staff.wagePerHour = c.perHour;
        break;
      case "rent":
        next.fixedCostPerDay = Math.max(0, next.fixedCostPerDay + c.perWeek / 7);
        break;
      case "unitCost":
        each(c.product, (p) => (p.unitCost = Math.max(0, p.unitCost * (1 + c.percent / 100))));
        break;
      case "seats":
        next.seats = Math.max(0, Math.round(c.count));
        break;
      case "speed":
        next.orderSeconds *= 1 - c.percent / 100;
        for (const p of next.products) p.serveSeconds *= 1 - c.percent / 100;
        break;
      case "delivery":
        next.delivery = { orders: c.orders / 100, fee: c.fee / 100, guessed: Boolean(c.guessed) };
        break;
      case "rival":
        // The rival is a shop of its own. See rival.ts.
        break;
    }
  }
  return next;
}

function validHours(from: number, to: number): OpenHours {
  const start = Math.max(0, Math.min(23, from));
  return { from: start, to: Math.max(start + 0.5, Math.min(24, to)) };
}

function uniqueId(base: string, products: Product[]): string {
  let id = base;
  for (let n = 2; products.some((p) => p.id === id); n++) id = `${base}-${n}`;
  return id;
}

export function weeklyOpenHours(b: Business): number {
  return b.open.reduce((sum, h) => sum + (h ? h.to - h.from : 0), 0);
}
