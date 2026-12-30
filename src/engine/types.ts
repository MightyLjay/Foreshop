/** 0 = Sunday … 6 = Saturday, matching Date.getDay(). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export interface Product {
  id: string;
  name: string;
  price: number;
  /** The price at which `share` was measured. Price effects are relative to this. */
  refPrice: number;
  unitCost: number;
  /** Relative popularity. Shares do not need to sum to 1. */
  share: number;
  /** Average seconds one staff member spends on it. */
  serveSeconds: number;
  /** Units prepared each morning, or null when made to order. */
  dailyStock: number | null;
  /** True when the product was introduced by the decision being tested. */
  isNew?: boolean;
}

export interface OpenHours {
  /** Decimal hours, 0–24. */
  from: number;
  to: number;
}

/** A price that only holds at certain times, or only for certain people. */
export interface Offer {
  /** A product id, or "all". */
  product: string;
  /** Change from the usual price. Negative for a discount. */
  percent: number;
  days?: Weekday[];
  /** Decimal hours. Without them the offer lasts all day. */
  from?: number;
  to?: number;
  /** Who gets it, such as "students", and the share of customers they are. */
  group?: string;
  share?: number;
  /** The second one is free. `percent` is then how strongly the offer pulls people in. */
  twoForOne?: boolean;
}

export interface Business {
  name: string;
  kind: string;
  currency: string;
  products: Product[];
  /** People who would come on each weekday if the shop were open all 24 hours. */
  demand: number[];
  /** Share of that demand by hour. Sums to 1. */
  hourShape: number[];
  open: (OpenHours | null)[];
  /** `byDay` holds the number on shift for each weekday when it is not the same all week. */
  staff: { count: number; wagePerHour: number; title: string; byDay?: number[] };
  /** Seconds to greet a customer and take payment, on top of making the items. */
  orderSeconds: number;
  /** Average number of items one customer buys. */
  itemsPerVisit: number;
  /** How long an average customer queues before giving up. */
  patienceMinutes: number;
  /** A 1% price rise loses about this many percent of buyers. */
  priceSensitivity: number;
  /** Chance of taking a second choice when the first is unavailable or too expensive. */
  switchChance: number;
  fixedCostPerDay: number;
  /** Average minutes a customer stays after being served. 0 = takeaway. */
  stayMinutes: number;
  seats: number;
  offers?: Offer[];
  /** More or fewer people than today, as a share of today's, for reasons outside the shop. */
  visitors?: { change: number; guessed: boolean };
  /** Orders brought by a delivery service, as a share of today's customers, and the part of the sale it keeps. */
  delivery?: { orders: number; fee: number; guessed: boolean };
}

export type Change =
  | { type: "price"; product: string; percent: number }
  | { type: "priceTo"; product: string; price: number }
  | { type: "hours"; days: Weekday[]; from: number; to: number }
  | { type: "close"; days: Weekday[] }
  | { type: "staff"; count: number }
  | { type: "stock"; product: string; percent: number }
  | { type: "addProduct"; name: string; price: number; unitCost: number }
  | { type: "removeProduct"; product: string }
  | {
      type: "offer";
      product: string;
      percent: number;
      days?: Weekday[];
      from?: number;
      to?: number;
      group?: string;
      share?: number;
      twoForOne?: boolean;
      guessed?: boolean;
    }
  | { type: "staffOn"; days: Weekday[]; count: number }
  | { type: "visitors"; percent: number; because: VisitorCause; guessed?: boolean }
  | { type: "spend"; amount: number; per: "week" | "month" | "once"; on: string }
  | { type: "wage"; perHour: number }
  | { type: "rent"; perWeek: number }
  | { type: "unitCost"; product: string; percent: number }
  | { type: "seats"; count: number }
  | { type: "speed"; percent: number }
  | { type: "delivery"; orders: number; fee: number; guessed?: boolean }
  /**
   * A rival shop, simulated like your own. Its prices are compared with yours today, in percent, and `walk` is the
   * number of minutes between the two shops.
   */
  | {
      type: "rival";
      news: RivalNews;
      price: number;
      walk: number;
      closes?: number;
      staff?: number;
      guessed?: boolean;
    };
/** What the question says about a rival: it opens, it moves its prices, or it has always been there. */
export const RIVAL_NEWS = ["opens", "prices", "none"] as const;
export type RivalNews = (typeof RIVAL_NEWS)[number];
/** Why more or fewer people come. It only changes the wording, never the numbers. */
export const VISITOR_CAUSES = ["rival", "weather", "ads", "event", "other"] as const;
export type VisitorCause = (typeof VISITOR_CAUSES)[number];

export interface Scenario {
  title: string;
  changes: Change[];
}

/** Everything about a person that must stay identical in both versions of the shop. */
export interface Customer {
  id: number;
  seed: number;
  /** Seconds after midnight. */
  arrival: number;
  /** Below 1: comes at today's prices. Above 1: only comes if it gets cheaper. */
  threshold: number;
  patience: number;
  switchDraw: number;
  extraDraw: number;
  speed: number;
  stay: number;
}

/** `full` means no free seat. `away` means they never set out. `rival` means they chose the shop next door instead. */
export const LEAVE_REASONS = ["price", "queue", "soldout", "closed", "missing", "full", "away", "rival"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];

export interface Visit {
  customer: Customer;
  bought: boolean;
  reason?: LeaveReason;
  /** True when this person only came because of the change. */
  isNew: boolean;
  wanted: string;
  items: string[];
  spent: number;
  /** Seconds after midnight. */
  arrive: number;
  serveStart: number;
  serveEnd: number;
  leave: number;
  server: number;
  /** Set for somebody who looked at the other shop first: "you" for your customers, "rival" for the rival's. */
  from?: "you" | "rival";
  /** What decided it. */
  because?: "price" | "queue" | "closed" | "taste";
}

export interface DayTotals {
  served: number;
  revenue: number;
  goodsCost: number;
  /** The part of `goodsCost` that is already paid for however many people come: goods prepared in advance, with enough left over for a few more. */
  prepaid: number;
  wasteCost: number;
  wages: number;
  fixed: number;
  profit: number;
  waitSeconds: number;
  lost: Record<LeaveReason, number>;
  gained: number;
  /** Customers who came at another time because the shop was closed when they first wanted to. */
  moved: number;
  /** Customers who came over from a rival. Only there when a rival is part of the test. */
  won?: number;
}

export interface DayResult extends DayTotals {
  visits: Visit[];
}
