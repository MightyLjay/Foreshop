import type { Business, Change, OpenHours, Product } from "./types";

export const slug = (name: string) =>
  name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const round = (n: number) => Math.round(n * 100) / 100;

/** Returns a new business with the changes applied. The original is never modified. */
export function applyChanges(business: Business, changes: Change[]): Business {
  const next: Business = {
    ...business,
    products: business.products.map((p) => ({ ...p })),
    open: business.open.map((h) => (h ? { ...h } : null)),
    staff: { ...business.staff },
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
        next.staff.count = Math.max(1, Math.min(12, Math.round(c.count)));
        break;
      case "stock":
        each(c.product, (p) => {
          if (p.dailyStock !== null) p.dailyStock = Math.max(0, Math.round(p.dailyStock * (1 + c.percent / 100)));
        });
        break;
      case "addProduct": {
        const shares = next.products.map((p) => p.share).sort((a, b) => a - b);
        const serve = next.products.map((p) => p.serveSeconds).sort((a, b) => a - b);
        const middle = (xs: number[]) => xs[Math.floor(xs.length / 2)] ?? 1;
        next.products.push({
          id: uniqueId(slug(c.name) || "new-product", next.products),
          name: c.name,
          price: round(c.price),
          refPrice: round(c.price),
          unitCost: round(c.unitCost),
          // With no history, assume it is about as popular as a typical product.
          share: middle(shares),
          serveSeconds: middle(serve),
          dailyStock: null,
          isNew: true,
        });
        break;
      }
      case "removeProduct":
        if (next.products.length > 1) next.products = next.products.filter((p) => p.id !== c.product);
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

/** Plain-language warnings about the parts of a test that rest on assumptions, not evidence. */
export function cautions(business: Business, changes: Change[]): string[] {
  const notes = new Set<string>();
  for (const c of changes) {
    if (c.type === "price" || c.type === "priceTo") {
      const p = c.type === "priceTo" ? business.products.find((x) => x.id === c.product) : undefined;
      const move = c.type === "price" ? c.percent / 100 : p ? c.price / p.price - 1 : 0;
      notes.add(Math.abs(move) > 0.15
        ? "This price change is larger than any we could check against real sales, so treat the result as a rough guide."
        : "Price reactions are the least proven part. Foreshop has been checked against two real price changes and got the direction of one wrong, so change prices in small steps and watch your customer numbers.");
    }
    if (c.type === "hours") {
      const unseen = c.days.some((d) => {
        const h = business.open[d];
        return !h || c.from < h.from || c.to > h.to;
      });
      if (unseen) notes.add("The shop has no sales history for the new hours, so their demand is an assumption with a wide range.");
    }
    if (c.type === "addProduct") notes.add("A new product has no sales history. We assume it is about as popular as a typical item on the menu.");
    if (c.type === "removeProduct") notes.add("How many regulars would accept something else instead is an assumption.");
  }
  return [...notes];
}
