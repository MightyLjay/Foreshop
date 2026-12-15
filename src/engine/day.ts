import { hash, hashText, logNormal, normal, poisson, rng } from "./random";
import type { Business, Customer, DayResult, LeaveReason, Product, Visit, Weekday } from "./types";

/** People up to this multiple of today's demand are drawn, so price cuts can attract some of them. */
export const MAX_DEMAND = 2.5;

/**
 * How much each quarter hour swings around its average, beyond pure chance. Measured from the
 * real bakery in data/bakery-visits.csv: 0.11 per hour, which is 0.22 per quarter hour.
 */
export const BURSTINESS = 0.22;

/**
 * Crowd size at a new price, relative to today. Matches the shop's price sensitivity for small
 * changes, and gets steeper as prices climb, because people tolerate a small rise more easily.
 */
export const reachAt = (priceRatio: number, sensitivity: number) =>
  Math.min(MAX_DEMAND, Math.exp(-sensitivity * (priceRatio - 1)));

/** Uncertain assumptions. Each simulated future draws its own values. */
export interface Assumptions {
  demandLevel: number;
  priceSensitivity: number;
  patience: number;
  /** Demand outside the hours and days the shop has data for. */
  unseenDemand: number;
  /** Extra visits a new product attracts, as a share of its own popularity. */
  novelty: number;
}

export const EXPECTED: Assumptions = {
  demandLevel: 1, priceSensitivity: 1, patience: 1, unseenDemand: 1, novelty: 0.2,
};

/**
 * Draws everyone who might come on one day. `known` is the shop as it runs today: its hours
 * tell us which demand has been observed and which is an assumption.
 */
export function drawCustomers(
  known: Business, day: Weekday, seed: number, a: Assumptions = EXPECTED, cap = MAX_DEMAND,
): Customer[] {
  const r = rng(hash(seed, 1));
  const hours = known.open[day];
  const list: Customer[] = [];
  for (let h = 0; h < 24; h++) {
    const observed = hours !== null && hours !== undefined && h + 0.5 > hours.from && h + 0.5 < hours.to;
    const mean = (known.demand[day] ?? 0) * (known.hourShape[h] ?? 0) * a.demandLevel * (observed ? 1 : a.unseenDemand);
    for (let quarter = 0; quarter < 4; quarter++) {
      // People arrive in bursts, not evenly.
      const burst = logNormal(r, 1, BURSTINESS);
      const count = poisson(r, (mean / 4) * burst * MAX_DEMAND);
      for (let i = 0; i < count; i++) {
        const s = hash(seed, (h * 4 + quarter) * 4096 + i + 17);
        const q = rng(s);
        const threshold = q() * MAX_DEMAND;
        // Nobody in either version of the shop would see this person, so skip the work.
        if (threshold >= cap) continue;
        list.push({
          id: 0, seed: s, threshold,
          arrival: (h + (quarter + q()) / 4) * 3600,
          patience: logNormal(q, known.patienceMinutes * 60 * a.patience, 0.6),
          switchDraw: q(),
          extraDraw: q(),
          speed: logNormal(q, 1, 0.35),
          stay: known.stayMinutes > 0 ? logNormal(q, known.stayMinutes * 60, 0.5) : 0,
        });
      }
    }
  }
  list.sort((x, y) => x.arrival - y.arrival);
  list.forEach((c, i) => (c.id = i));
  return list;
}

/** The largest threshold that could matter in this shop. Lets us skip people nobody would see. */
export function reachCap(shop: Business, a: Assumptions): number {
  let cap = 1;
  for (const p of shop.products) {
    const reach = reachAt(p.price / p.refPrice, shop.priceSensitivity * a.priceSensitivity);
    cap = Math.max(cap, reach * (p.isNew ? 1 + a.novelty : 1));
  }
  return Math.min(MAX_DEMAND, cap);
}

/**
 * Ranks products for one person. The random part depends only on the person and the product,
 * so the same person has the same taste in both versions of the shop.
 */
function tastes(c: Customer, products: Product[], keys: number[], into: Float64Array): number {
  let best = 0;
  for (let i = 0; i < products.length; i++) {
    const u = (hash(c.seed, keys[i] ?? 0) + 0.5) / 4294967296;
    into[i] = Math.log(Math.max(products[i]?.share ?? 0, 1e-9)) - Math.log(-Math.log(u));
    if ((into[i] ?? 0) > (into[best] ?? 0)) best = i;
  }
  return best;
}

const emptyLost = (): Record<LeaveReason, number> => ({ price: 0, queue: 0, soldout: 0, closed: 0, missing: 0 });

/**
 * Runs one shop day. `before` is the shop without the decision, used to tell whether a
 * person's favourite was removed and whether they came because of the change.
 */
export function runDay(
  shop: Business, before: Business, day: Weekday, customers: Customer[],
  a: Assumptions = EXPECTED, keepVisits = false,
): DayResult {
  const sensitivity = shop.priceSensitivity * a.priceSensitivity;
  const all = [...shop.products, ...before.products.filter((p) => !shop.products.some((q) => q.id === p.id))];
  const keys = all.map((p) => hashText(p.id));
  const offered = new Map(shop.products.map((p) => [p.id, p]));
  const stock = new Map(shop.products.map((p) => [p.id, p.dailyStock ?? Infinity]));
  const hours = shop.open[day] ?? null;
  const free = new Array<number>(shop.staff.count).fill(0);
  const scores = new Float64Array(all.length);
  const reaches = new Map(shop.products.map((p) => [p.id, reachAt(p.price / p.refPrice, sensitivity)]));
  /** How far the crowd grows or shrinks for a product at its current price. */
  const reach = (p: Product) => reaches.get(p.id) ?? 1;

  const out: DayResult = {
    served: 0, revenue: 0, goodsCost: 0, wasteCost: 0, wages: 0, fixed: 0, profit: 0,
    waitSeconds: 0, lost: emptyLost(), gained: 0, visits: [],
  };
  const used = new Map<string, number>();

  for (const c of customers) {
    const favourite = all[tastes(c, all, keys, scores)];
    if (!favourite) continue;
    const noveltyReach = favourite.isNew ? 1 + a.novelty : 1;
    const comesToday = c.threshold < 1;
    const isOpen = hours !== null && c.arrival >= hours.from * 3600 && c.arrival < hours.to * 3600;

    let choice: Product | undefined;
    let reason: LeaveReason | undefined;
    let isNew = false;

    if (!isOpen) {
      if (!comesToday) continue;
      reason = "closed";
    } else {
      const first = offered.get(favourite.id);
      if (!first) reason = "missing";
      else if (c.threshold >= reach(first) * noveltyReach) reason = "price";
      else if ((stock.get(first.id) ?? 0) < 1) reason = "soldout";
      else choice = first;

      // People who were never going to come are invisible, not lost.
      if (!choice && !comesToday) continue;

      if (!choice && c.switchDraw < shop.switchChance) {
        const order = all.map((_, i) => i).sort((x, y) => (scores[y] ?? 0) - (scores[x] ?? 0));
        for (const i of order.slice(1, 4)) {
          const alt = all[i] && offered.get(all[i].id);
          if (alt && (stock.get(alt.id) ?? 0) >= 1 && c.threshold < reach(alt)) {
            choice = alt;
            reason = undefined;
            break;
          }
        }
      }
      isNew = !comesToday;
    }

    let serveStart = c.arrival;
    let serveEnd = c.arrival;
    let server = -1;
    const items: string[] = [];
    let spent = 0;

    if (choice) {
      for (let s = 0; s < free.length; s++) {
        if (server < 0 || (free[s] ?? 0) < (free[server] ?? 0)) server = s;
      }
      serveStart = Math.max(c.arrival, free[server] ?? 0);
      if (serveStart - c.arrival > c.patience) {
        reason = "queue";
        serveStart = c.arrival + c.patience;
        serveEnd = serveStart;
        server = -1;
      } else {
        const take = (p: Product) => {
          items.push(p.id);
          spent += p.price;
          out.goodsCost += p.unitCost;
          stock.set(p.id, (stock.get(p.id) ?? 0) - 1);
          used.set(p.id, (used.get(p.id) ?? 0) + 1);
        };
        take(choice);
        let work = shop.orderSeconds + choice.serveSeconds;
        const extras = poisson(rng(hash(c.seed, 99)), Math.max(0, shop.itemsPerVisit - 1));
        for (let k = 0; k < extras; k++) {
          const pick = pickByShare(shop.products, hash(c.seed, 200 + k) / 4294967296);
          if (pick && (stock.get(pick.id) ?? 0) >= 1 && c.threshold < reach(pick)) {
            take(pick);
            work += pick.serveSeconds * 0.6;
          }
        }
        serveEnd = serveStart + work * c.speed;
        free[server] = serveEnd;
      }
    }

    const bought = items.length > 0;
    if (bought) {
      out.served++;
      out.revenue += spent;
      out.waitSeconds += serveStart - c.arrival;
      if (isNew) out.gained++;
    } else if (reason && comesToday) {
      out.lost[reason]++;
    }
    if (keepVisits && (bought || comesToday)) {
      out.visits.push({
        customer: c, bought, reason: bought ? undefined : reason, isNew, wanted: favourite.id, items, spent,
        arrive: c.arrival, serveStart, serveEnd, leave: bought ? serveEnd + c.stay : serveEnd, server,
      });
    }
  }

  if (hours) {
    out.wages = (hours.to - hours.from) * shop.staff.count * shop.staff.wagePerHour;
    for (const p of shop.products) {
      if (p.dailyStock !== null) out.wasteCost += Math.max(0, p.dailyStock - (used.get(p.id) ?? 0)) * p.unitCost;
    }
  }
  out.fixed = shop.fixedCostPerDay;
  out.profit = out.revenue - out.goodsCost - out.wasteCost - out.wages - out.fixed;
  return out;
}

function pickByShare(products: Product[], u: number): Product | undefined {
  const total = products.reduce((s, p) => s + p.share, 0);
  let at = u * total;
  for (const p of products) {
    at -= p.share;
    if (at <= 0) return p;
  }
  return products.at(-1);
}

/** One possible future: a draw for everything we are unsure about. */
export function drawAssumptions(seed: number, spread: Spread = DEFAULT_SPREAD): Assumptions {
  const r = rng(hash(seed, 7));
  return {
    demandLevel: Math.max(0.2, 1 + spread.demand * normal(r)),
    priceSensitivity: logNormal(r, 1, spread.price),
    patience: logNormal(r, 1, spread.patience),
    unseenDemand: logNormal(r, 1, spread.unseen),
    novelty: r() * 0.4,
  };
}

export interface Spread { demand: number; price: number; patience: number; unseen: number }
export const DEFAULT_SPREAD: Spread = { demand: 0.12, price: 0.5, patience: 0.25, unseen: 0.5 };
