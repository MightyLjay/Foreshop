import { ABOUT, crowdOf, draw, drawCustomers, openShop, reachCap, runDay, type Assumptions, type Crowd } from "./day";
import { hash, logNormal, normal, rng } from "./random";
import { applyChanges } from "./scenario";
import type { Business, Change, Customer, DayResult, RivalNews, Visit, Weekday } from "./types";

/**
 * A rival is a second shop in the same simulator, with its own prices, hours, staff, seats and customers.
 * Everybody who sets out looks at both shops when they arrive and picks one, so lost customers are a
 * result here and not something the owner has to guess.
 *
 * How people split between two shops is an assumption. No sales record used by this project shows it.
 */
export type RivalChange = Extract<Change, { type: "rival" }>;

/** What is unsure about how people choose. Each simulated future draws its own values. */
export interface Choosing {
  /** How strongly a difference in price moves people between the shops. */
  pull: number;
  /** How attached people are to the shop they know when a new one opens. */
  habit: number;
  /** Size of the rival's own crowd compared with yours. */
  crowd: number;
}
/**
 * A 10% lower price moves about 12% of a rival's customers. A new shop next door with the same prices takes
 * about 11% of yours, and one that is a fifth cheaper about 17%, which is what a supermarket lost when a
 * Wal-Mart opened nearby (Singh, Hansen and Blattberg, Marketing Science, 2006).
 */
export const EXPECTED_CHOICE: Choosing = { pull: 2.5, habit: 2.1, crowd: 1 };

/**
 * The usual price sensitivity counts everybody who stops coming, including those who go somewhere else. With a
 * rival those people are simulated one by one, so only the ones who stay away from every shop are left:
 * 0.7 of the usual 1.2, from the research named on the proof page.
 */
const STAYS_AWAY = 0.7 / 1.2;

/** Drawn apart from every other assumption, so a test without a rival never changes. */
export function drawChoosing(seed: number): Choosing {
  const r = rng(hash(seed, 8));
  return {
    pull: logNormal(r, EXPECTED_CHOICE.pull, 0.4),
    habit: Math.max(0.5, EXPECTED_CHOICE.habit + 0.5 * normal(r)),
    crowd: logNormal(r, EXPECTED_CHOICE.crowd, 0.25),
  };
}

export const rivalOf = (changes: Change[]): RivalChange | undefined =>
  changes.find((c): c is RivalChange => c.type === "rival");

/** Things that happen to a shop, as opposed to what its owner decides. */
export const isEvent = (c: Change) =>
  (c.type === "rival" && c.news !== "none") || (c.type === "visitors" && c.because !== "ads");

/** Weather and events reach everybody in the street. */
const reachesBoth = (c: Change) => c.type === "visitors" && ["weather", "event", "other"].includes(c.because);

const round = (n: number) => Math.max(0.01, Math.round(n * 100) / 100);
const alone = (b: Business): Business => ({ ...b, priceSensitivity: b.priceSensitivity * STAYS_AWAY });

/** The rival as a business: a shop like yours is today, apart from what the question says about it. */
export function rivalShop(today: Business, r: RivalChange): Business {
  return {
    ...today,
    name: "The rival",
    products: today.products.map((p) => ({ ...p, price: round(p.price * (1 + r.price / 100)) })),
    open: today.open.map((h) => (h ? { from: h.from, to: r.closes ? Math.max(h.from + 1, r.closes) : h.to } : null)),
    staff: { ...today.staff, ...(r.staff ? { count: r.staff, byDay: undefined } : {}) },
  };
}

/** Two shops on one street, on one day. */
export interface World {
  mine: Business;
  rival: Business | null;
}
export interface Street {
  /** Your shop as it is today, before anything in the question happens. */
  today: Business;
  news: RivalNews;
  /** Minutes on foot between the two shops. */
  walk: number;
  /** The rival before it answers. */
  rival: Business;
  /** Before the rival moved its prices, when that is part of the question. Everybody was happy with their shop then. */
  was: World | null;
  /** Without your decision. What the rival does has already happened, unless it is all the question is about. */
  still: World;
  /** With your decision. */
  decided: World;
  /** False when the question is only about what the rival does, so there is nothing for it to answer. */
  decision: boolean;
}

export function streetOf(today: Business, changes: Change[]): Street | null {
  const r = rivalOf(changes);
  if (!r) return null;
  const rival = alone(rivalShop(today, r)),
    decision = changes.some((c) => !isEvent(c) && c.type !== "rival"),
    outside = changes.filter((c) => reachesBoth(c)),
    events = changes.filter(isEvent);
  // Before it moved, a rival charged what you do.
  const before = r.news === "prices" ? alone(rivalShop(today, { ...r, price: 0 })) : r.news === "none" ? rival : null;
  const was: World = { mine: alone(today), rival: before };
  // Something outside both shops is there with or without the decision.
  const still: World = decision
    ? { mine: alone(applyChanges(today, events)), rival: applyChanges(rival, outside) }
    : was;
  return {
    today,
    news: r.news,
    walk: r.walk,
    rival,
    was: r.news === "prices" && decision ? was : null,
    still,
    decided: { mine: alone(applyChanges(today, changes)), rival: applyChanges(rival, outside) },
    decision,
  };
}

/** What each person saw when they set out, for your crowd and for theirs: price and wait at home, then at the other shop. */
export interface Looked {
  mine: Float64Array;
  theirs: Float64Array;
}

/** A minute of somebody's time, as a share of what they usually spend. It counts for as much as the shop pays its staff for a minute. */
export function minuteOf(b: Business): number {
  const share = b.products.reduce((s, p) => s + p.share, 0) || 1,
    usual = (b.products.reduce((s, p) => s + p.refPrice * p.share, 0) / share) * b.itemsPerVisit;
  return usual > 0 ? b.staff.wagePerHour / 60 / usual : 0;
}

/** Numbers of the rival's customers start here, so the two crowds never share one. */
export const THEIRS = 100_000;

/** Everybody who might set out for either shop on one day. */
export function drawStreet(s: Street, day: Weekday, seed: number, a: Assumptions, ch: Choosing, worlds: World[]) {
  const cap = Math.max(...worlds.flatMap((w) => [reachCap(w.mine, a), ...(w.rival ? [reachCap(w.rival, a)] : [])]));
  const mine = drawCustomers(s.today, day, seed, a, cap);
  const theirs = drawCustomers(s.today, day, hash(seed, 977), { ...a, demandLevel: a.demandLevel * ch.crowd }, cap);
  for (const c of theirs) c.id += THEIRS;
  return { mine: crowdOf(mine), theirs: crowdOf(theirs) };
}

/** How much somebody prefers the shop they usually go to. Half of all people care little and switch easily. */
const attachment = (c: Customer) => {
  const u = draw(c, ABOUT.taste);
  return Math.log((1 + u) / (1 - u));
};
const taste = (c: Customer) => {
  const u = (draw(c, ABOUT.taste) * 4294967296 + 0.5) / 4294967296;
  return Math.log(u / (1 - u));
};

export interface TwoShops {
  mine: DayResult;
  rival: DayResult;
  looked: Looked;
}

/**
 * Runs both shops through one day, side by side. People arrive in order, see the prices and the queues, and choose.
 * `usual` is what they saw without the decision: whoever was happy with their shop only leaves when something about
 * the two shops has changed, so a decision that changes nothing moves nobody.
 */
export function runStreet(
  s: Street,
  w: World & { rival: Business },
  day: Weekday,
  people: { mine: Crowd; theirs: Crowd },
  a: Assumptions,
  ch: Choosing,
  usual: Looked | null = null,
  keepVisits = false,
  answer?: { at: number; shop: Business },
): TwoShops {
  const minute = minuteOf(s.today);
  const mine = openShop(w.mine, s.today, day, a, keepVisits),
    rival = openShop(w.rival, s.rival, day, a, keepVisits);
  const m = people.mine.people,
    t = people.theirs.people;
  const looked: Looked = { mine: new Float64Array(m.length * 4), theirs: new Float64Array(t.length * 4) };
  let i = 0,
    j = 0,
    turned = false;
  while (i < m.length || j < t.length) {
    const yours = j >= t.length || (i < m.length && m[i]!.arrival <= t[j]!.arrival);
    const c = yours ? m[i]! : t[j]!,
      k = yours ? i++ : j++,
      crowd = yours ? people.mine : people.theirs;
    if (answer && !turned && c.arrival >= answer.at) {
      rival.turn(answer.shop);
      turned = true;
    }
    const [home, other] = yours ? [mine, rival] : [rival, mine];
    const here = home.look(c, k, crowd);
    const there = here && other.look(c, k, crowd, true);
    // Not going out, or coming at another time.
    if (!here || !there) {
      home.enter(c, k, crowd);
      continue;
    }
    const saw = yours ? looked.mine : looked.theirs,
      n = k * 4;
    saw[n] = here.price;
    saw[n + 1] = here.wait;
    saw[n + 2] = there.price;
    saw[n + 3] = there.wait;
    /** How much better the other shop is on price and on time, and how much somebody has to gain before they switch. */
    let price = 0,
      time = 0,
      stays: number;
    if (yours && s.news === "opens") {
      price = here.price - there.price;
      time = (here.wait - there.wait - s.walk) * minute;
      stays = ch.habit + taste(c);
    } else {
      const was = usual && (yours ? usual.mine : usual.theirs);
      if (was) {
        price = here.price - was[n]! - (there.price - was[n + 2]!);
        time = (here.wait - was[n + 1]! - (there.wait - was[n + 3]!)) * minute;
      }
      stays = attachment(c) + ch.pull * s.walk * minute;
    }
    if (there.shut || (price + time) * ch.pull <= stays) {
      home.enter(c, k, crowd);
      continue;
    }
    // Whoever finds nothing at home leaves for that reason, and is served next door.
    if (here.shut) home.enter(c, k, crowd);
    else home.lose(c);
    const because: Visit["because"] = here.shut ?? (price + time < 0.005 ? "taste" : price >= time ? "price" : "queue");
    other.enter(c, k, crowd, yours ? "you" : "rival", because);
  }
  // A rival that stays open longer than anybody who came still has to pay for those hours.
  if (answer && !turned) rival.turn(answer.shop);
  return { mine: mine.close(), rival: rival.close(), looked };
}

/** What everybody saw before anything changed, or null when the day itself is that world. */
export function sawBefore(
  s: Street,
  day: Weekday,
  people: { mine: Crowd; theirs: Crowd },
  a: Assumptions,
  ch: Choosing,
): Looked | null {
  return s.was ? runWorld(s, s.was, day, people, a, ch).looked : null;
}

/** A day in one of the worlds, with or without a rival in it. */
export function runWorld(
  s: Street,
  w: World,
  day: Weekday,
  people: { mine: Crowd; theirs: Crowd },
  a: Assumptions,
  ch: Choosing,
  usual: Looked | null = null,
  keepVisits = false,
  answer?: { at: number; shop: Business },
): { mine: DayResult; rival: DayResult | null; looked: Looked | null } {
  if (!w.rival)
    return {
      mine: runDay(w.mine, s.today, day, people.mine.people, a, keepVisits, people.mine),
      rival: null,
      looked: null,
    };
  return runStreet(s, { mine: w.mine, rival: w.rival }, day, people, a, ch, usual, keepVisits, answer);
}

/* What the rival can do about it */

export const ANSWERS = ["nothing", "match", "undercut", "longer"] as const;
export type AnswerKind = (typeof ANSWERS)[number];
/** How far below your prices a rival goes when it undercuts you, in percent. */
export const UNDERCUT = 5;

const samePrices = (x: Business, y: Business) =>
  JSON.stringify(x.offers ?? []) === JSON.stringify(y.offers ?? []) &&
  x.products.every((p) => (y.products.find((q) => q.id === p.id)?.price ?? p.price) === p.price);

export interface Answer {
  kind: AnswerKind;
  /** The rival as it would then be. */
  shop: Business;
  /** The same step without your decision. The rival could always have taken it, so only what your decision adds counts. */
  anyway?: Business;
}

/**
 * Everything the rival could do about a decision. Doing nothing always comes first. It answers prices with prices:
 * both shops live with the prices they have today, so hiring somebody does not start a price war.
 */
export function answersTo(today: Business, mine: Business, rival: Business): Answer[] {
  const list: Answer[] = [{ kind: "nothing", shop: rival }];
  const priced = (percent: number): Business => ({
    ...rival,
    offers: mine.offers,
    products: rival.products.map((p) => {
      const yours = mine.products.find((q) => q.id === p.id);
      return yours ? { ...p, price: round(yours.price * (1 + percent / 100)) } : p;
    }),
  });
  if (!samePrices(today, mine))
    for (const [kind, percent] of [["match", 0] as const, ["undercut", -UNDERCUT] as const])
      if (!samePrices(rival, priced(percent))) list.push({ kind, shop: priced(percent) });
  const open = rival.open.map((h, d) => {
    const yours = mine.open[d] ?? null;
    if (!h && !yours) return null;
    return {
      from: Math.min(h?.from ?? 24, yours?.from ?? 24),
      to: Math.min(24, Math.max(h?.to ?? 0, yours?.to ?? 0) + 1),
    };
  });
  if (JSON.stringify(open) !== JSON.stringify(rival.open))
    list.push({ kind: "longer", shop: { ...rival, open }, anyway: { ...rival, open } });
  return list;
}

/** A rival only reacts when it notices: its customers or its profit move by at least this share. */
export const NOTICES = 0.02;
/** An answer has to be worth at least this share of its sales. Smaller gains are not worth the trouble. */
export const WORTH_IT = 0.005;
