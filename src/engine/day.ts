import { hash, hashText, logNormal, normal, poisson, rng } from "./random";
import {
  LEAVE_REASONS,
  type Business,
  type Customer,
  type DayResult,
  type LeaveReason,
  type Offer,
  type Product,
  type Weekday,
} from "./types";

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

/** Share of customers who want to sit down, in a shop with seats. The rest take away. */
export const SITTERS = 0.5;
/** Share of those who leave when every seat is taken, instead of taking their order away. */
export const LEAVE_WHEN_FULL = 0.5;
/** People who would come this long before or after a cheaper time wait for it, if their day allows. */
const WAIT_FOR_OFFER = 1.5;
/** "Two for one" pulls people in about as strongly as this price cut, because the second one is worth less to them. */
export const TWO_FOR_ONE_PULL = -25;

/** Uncertain assumptions. Each simulated future draws its own values. */
export interface Assumptions {
  demandLevel: number;
  priceSensitivity: number;
  patience: number;
  /** Demand outside the hours and days the shop has data for. */
  unseenDemand: number;
  /** Extra visits a new product attracts, as a share of its own popularity. */
  novelty: number;
  /** How popular a new product turns out, compared with a typical one. */
  newShare: number;
  /** Share of customers who come at another time when the shop is closed at the time they wanted. */
  flexible: number;
  /** How strong an effect from outside the shop turns out, when its size is our guess. */
  outside: number;
}

export const EXPECTED: Assumptions = {
  demandLevel: 1,
  priceSensitivity: 1,
  patience: 1,
  unseenDemand: 1,
  novelty: 0.2,
  newShare: 1,
  flexible: 0.25,
  outside: 1,
};

/** A fixed random number for one person and one question, the same in both versions of the shop. */
const draw = (c: Customer, about: number) => hash(c.seed, about) / 4294967296;
const ABOUT = { flexible: 61, sits: 62, staysWhenFull: 63, delivery: 64 } as const;

const within = (arrival: number, h: { from: number; to: number } | null | undefined) =>
  h != null && arrival >= h.from * 3600 && arrival < h.to * 3600;

/** People on shift on one weekday. */
export const staffOn = (b: Business, day: Weekday) => b.staff.byDay?.[day] ?? b.staff.count;

/** How many people come compared with today, for reasons outside the shop. */
const visitorsOf = (b: Business, a: Assumptions) =>
  b.visitors ? Math.max(0, 1 + b.visitors.change * (b.visitors.guessed ? a.outside : 1)) : 1;
const deliveriesOf = (b: Business, a: Assumptions) =>
  b.delivery ? Math.min(1, b.delivery.orders * (b.delivery.guessed ? a.outside : 1)) : 0;

/** True when this person gets this offer on this product today. */
function applies(o: Offer, p: Product, c: Customer, day: Weekday, a: Assumptions): boolean {
  if (o.product !== "all" && o.product !== p.id) return false;
  if (o.days && !o.days.includes(day)) return false;
  if (o.share !== undefined && draw(c, hashText(o.group ?? "some")) >= o.share) return false;
  if (o.from === undefined || o.to === undefined || within(c.arrival, { from: o.from, to: o.to })) return true;
  // Some of the people who come just before or after a cheaper time wait for it.
  return (
    o.percent < 0 &&
    within(c.arrival, { from: o.from - WAIT_FOR_OFFER, to: o.to + WAIT_FOR_OFFER }) &&
    draw(c, ABOUT.flexible) < a.flexible
  );
}

/**
 * Draws everyone who might come on one day. `known` is the shop as it runs today: its hours
 * tell us which demand has been observed and which is an assumption.
 */
export function drawCustomers(
  known: Business,
  day: Weekday,
  seed: number,
  a: Assumptions = EXPECTED,
  cap = MAX_DEMAND,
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
          id: 0,
          seed: s,
          threshold,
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
  if (shop.delivery) return MAX_DEMAND;
  let cap = 1;
  for (const p of shop.products) {
    const cheapest = (shop.offers ?? []).reduce(
      (m, o) => (o.percent < 0 && (o.product === "all" || o.product === p.id) ? m * (1 + o.percent / 100) : m),
      1,
    );
    const reach = reachAt((p.price * cheapest) / p.refPrice, shop.priceSensitivity * a.priceSensitivity);
    cap = Math.max(cap, reach * (p.isNew ? 1 + a.novelty : 1));
  }
  return Math.min(MAX_DEMAND, cap * Math.max(1, visitorsOf(shop, a)));
}

/**
 * Picks a product for one person. The random part depends only on the person and the product, so
 * adding or removing something from the menu never changes what everyone else would have chosen.
 */
function favourite(
  seed: number,
  weights: Float64Array,
  keys: number[],
  into: Float64Array | null,
  skip?: (i: number) => boolean,
): number {
  let best = -1,
    least = Infinity;
  for (let i = 0; i < weights.length; i++) {
    const u = (hash(seed, keys[i] ?? 0) + 0.5) / 4294967296;
    const wait = -Math.log(u) / Math.max(weights[i] ?? 0, 1e-9);
    if (into) into[i] = wait;
    if (wait < least && !skip?.(i)) {
      least = wait;
      best = i;
    }
  }
  return best;
}

const emptyLost = () => Object.fromEntries(LEAVE_REASONS.map((r) => [r, 0])) as Record<LeaveReason, number>;

/**
 * Runs one shop day. `before` is the shop without the decision, used to tell whether a
 * person's favourite was removed and whether they came because of the change.
 */
export function runDay(
  shop: Business,
  before: Business,
  day: Weekday,
  customers: Customer[],
  a: Assumptions = EXPECTED,
  keepVisits = false,
): DayResult {
  const sensitivity = shop.priceSensitivity * a.priceSensitivity;
  const all = [...shop.products, ...before.products.filter((p) => !shop.products.some((q) => q.id === p.id))];
  const keys = all.map((p) => hashText(p.id));
  const weightOf = (p: Product) => p.share * (p.isNew ? a.newShare : 1);
  const weights = Float64Array.from(all, weightOf);
  const menuWeights = weights.slice(0, shop.products.length);
  const offered = new Map(shop.products.map((p) => [p.id, p]));
  const stock = new Map(shop.products.map((p) => [p.id, p.dailyStock ?? Infinity]));
  const hours = shop.open[day] ?? null;
  const usual = before.open[day] ?? null;
  const staff = staffOn(shop, day);
  const free = new Array<number>(staff).fill(0);
  const scores = new Float64Array(all.length);
  const reaches = new Map(shop.products.map((p) => [p.id, reachAt(p.price / p.refPrice, sensitivity)]));
  const visitors = visitorsOf(shop, a);
  const orders = deliveriesOf(shop, a);
  const offers = shop.offers ?? [];
  // A shop that takes its last seat away still has customers who expect one.
  const seats =
    shop.stayMinutes > 0 && (shop.seats > 0 || before.seats > 0) ? new Array<number>(shop.seats).fill(0) : null;

  /** What this person pays for a product now, and how strongly that pulls them in. */
  const terms = (p: Product, c: Customer): { price: number; reach: number; free: boolean } => {
    let price = p.price,
      pull = 1,
      twoForOne = false;
    for (const o of offers) {
      if (!applies(o, p, c, day, a)) continue;
      if (o.twoForOne) {
        twoForOne = true;
        pull *= 1 + o.percent / 100;
      } else price *= 1 + o.percent / 100;
    }
    if (price === p.price && pull === 1) return { price, reach: reaches.get(p.id) ?? 1, free: false };
    return {
      price: Math.round(price * 100) / 100,
      reach: reachAt((price * pull) / p.refPrice, sensitivity),
      free: twoForOne,
    };
  };

  const out: DayResult = {
    served: 0,
    revenue: 0,
    goodsCost: 0,
    prepaid: 0,
    wasteCost: 0,
    wages: 0,
    fixed: 0,
    profit: 0,
    waitSeconds: 0,
    lost: emptyLost(),
    gained: 0,
    moved: 0,
    visits: [],
  };
  const used = new Map<string, number>();
  let fees = 0;

  for (const c of customers) {
    // People at the far end of the crowd only ever order for delivery.
    const delivered = orders > 0 && c.threshold >= MAX_DEMAND - orders;
    /** Where this person sits in the crowd, after anything outside the shop made it grow or shrink. */
    const keen = delivered ? 0 : visitors > 0 ? c.threshold / visitors : Infinity;
    const comesToday = c.threshold < 1;
    const isOpen = within(c.arrival, hours),
      wasOpen = within(c.arrival, usual);
    const flexible = isOpen !== wasOpen && draw(c, ABOUT.flexible) < a.flexible;
    // Someone who used to come at another time and now comes in the new hours is not an extra customer.
    if (isOpen && !wasOpen && flexible && !delivered) continue;
    const elsewhen = !isOpen && wasOpen && flexible && comesToday;

    let at = favourite(c.seed, weights, keys, scores);
    let first = all[at];
    if (!first) continue;
    // Nobody stops coming because something new is too expensive for them. They want what they always wanted.
    if (first.isNew && keen >= terms(first, c).reach * (1 + a.novelty)) {
      at = favourite(c.seed, weights, keys, null, (i) => all[i]?.isNew === true);
      first = all[at] ?? first;
    }
    const noveltyReach = first.isNew ? 1 + a.novelty : 1;

    let choice: Product | undefined;
    let reason: LeaveReason | undefined;
    let isNew = false;

    if (!isOpen && !elsewhen) {
      if (!comesToday) continue;
      reason = "closed";
    } else {
      const wanted = offered.get(first.id);
      const pull = wanted ? terms(wanted, c).reach * noveltyReach : 1;
      if (comesToday && keen >= pull && c.threshold < pull) reason = "away";
      else if (!wanted) reason = keen < 1 ? "missing" : "away";
      else if (keen >= pull) reason = "price";
      else if (!elsewhen && (stock.get(wanted.id) ?? 0) < 1) reason = "soldout";
      else choice = wanted;

      // People who were never going to come are invisible, not lost.
      if (!choice && !comesToday) continue;

      if (!choice && reason !== "away" && c.switchDraw < shop.switchChance) {
        const order = all
          .map((_, i) => i)
          .sort((x, y) => (scores[x] ?? 0) - (scores[y] ?? 0))
          .filter((i) => i !== at);
        for (const i of order.slice(0, 3)) {
          const alt = all[i] && offered.get(all[i].id);
          if (alt && (elsewhen || (stock.get(alt.id) ?? 0) >= 1) && keen < terms(alt, c).reach) {
            choice = alt;
            reason = undefined;
            break;
          }
        }
      }
      isNew = !comesToday;
    }

    const sits = seats !== null && !delivered && !elsewhen && draw(c, ABOUT.sits) < SITTERS;
    if (choice && sits && draw(c, ABOUT.staysWhenFull) < LEAVE_WHEN_FULL && seats.every((until) => until > c.arrival)) {
      choice = undefined;
      reason = "full";
      if (!comesToday) continue;
    }

    let serveStart = c.arrival;
    let serveEnd = c.arrival;
    let leave = c.arrival;
    let server = -1;
    const items: string[] = [];
    let spent = 0;
    let goods = 0;

    if (choice) {
      if (!elsewhen) {
        for (let s = 0; s < free.length; s++) if (server < 0 || (free[s] ?? 0) < (free[server] ?? 0)) server = s;
        serveStart = Math.max(c.arrival, free[server] ?? 0);
      }
      // A courier waits longer than a customer would.
      if (serveStart - c.arrival > c.patience * (delivered ? 3 : 1)) {
        reason = "queue";
        serveStart = c.arrival + c.patience;
        serveEnd = serveStart;
        server = -1;
        if (!comesToday) continue;
      } else {
        const take = (p: Product) => {
          const t = terms(p, c);
          for (let n = t.free && (elsewhen || (stock.get(p.id) ?? 0) >= 2) ? 2 : 1; n > 0; n--) {
            items.push(p.id);
            goods += p.unitCost;
            if (elsewhen) continue;
            stock.set(p.id, (stock.get(p.id) ?? 0) - 1);
            used.set(p.id, (used.get(p.id) ?? 0) + 1);
          }
          spent += t.price;
        };
        take(choice);
        let work = shop.orderSeconds + choice.serveSeconds;
        const extras = poisson(rng(hash(c.seed, 99)), Math.max(0, shop.itemsPerVisit - 1));
        for (let k = 0; k < extras; k++) {
          const s = hash(c.seed, 200 + k);
          let pick = shop.products[favourite(s, menuWeights, keys, null)];
          if (pick?.isNew && keen >= terms(pick, c).reach)
            pick = shop.products[favourite(s, menuWeights, keys, null, (i) => shop.products[i]?.isNew === true)];
          if (pick && (elsewhen || (stock.get(pick.id) ?? 0) >= 1) && keen < terms(pick, c).reach) {
            take(pick);
            work += pick.serveSeconds * 0.6;
          }
        }
        if (!elsewhen) {
          serveEnd = serveStart + work * c.speed;
          free[server] = serveEnd;
        }
        leave = serveEnd;
        if (sits) {
          const seat = seats.findIndex((until) => until <= serveEnd);
          if (seat >= 0) {
            leave = serveEnd + c.stay;
            seats[seat] = leave;
          }
        }
      }
    }

    const bought = items.length > 0;
    // Part of the delivery orders come from people who would have walked in. Those only cost the fee.
    const swapped = delivered && draw(c, ABOUT.delivery) < a.flexible;
    if (bought) {
      if (delivered) fees += spent * (shop.delivery?.fee ?? 0);
      if (!swapped) {
        out.served++;
        out.revenue += spent;
        out.goodsCost += goods;
        out.waitSeconds += serveStart - c.arrival;
        if (isNew) out.gained++;
        if (elsewhen) out.moved++;
      }
    } else if (reason && comesToday) {
      out.lost[reason]++;
    }
    // People who stayed away or came at another time are not in the street today.
    if (keepVisits && (bought || comesToday) && !elsewhen && reason !== "away") {
      out.visits.push({
        customer: c,
        bought,
        reason: bought ? undefined : reason,
        isNew,
        wanted: first.id,
        items,
        spent: Math.round(spent * 100) / 100,
        arrive: c.arrival,
        serveStart,
        serveEnd,
        leave: bought ? leave : serveEnd,
        server,
      });
    }
  }

  if (hours) {
    out.wages = (hours.to - hours.from) * staff * shop.staff.wagePerHour;
    for (const p of shop.products) {
      if (p.dailyStock === null) continue;
      const sold = used.get(p.id) ?? 0,
        left = Math.max(0, p.dailyStock - sold);
      out.wasteCost += left * p.unitCost;
      // Only some of it when little is left, because a full shop then runs out. Twice what is left over comes
      // closest to what extra customers really add, across the kinds of shop that prepare goods.
      if (sold > 0) out.prepaid += Math.min(sold, left * 2) * p.unitCost;
    }
  }
  out.fixed = shop.fixedCostPerDay + fees;
  out.profit = out.revenue - out.goodsCost - out.wasteCost - out.wages - out.fixed;
  return out;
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
    newShare: logNormal(r, 1, 0.5),
    flexible: r() * 0.5,
    outside: logNormal(r, 1, 0.4),
  };
}

export interface Spread {
  demand: number;
  price: number;
  patience: number;
  unseen: number;
}
export const DEFAULT_SPREAD: Spread = { demand: 0.12, price: 0.5, patience: 0.25, unseen: 0.5 };
