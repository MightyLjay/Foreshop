/** 0 = Sunday … 6 = Saturday, matching Date.getDay(). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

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
  staff: { count: number; wagePerHour: number; title: string };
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
}

export type Change =
  | { type: "price"; product: string; percent: number }
  | { type: "priceTo"; product: string; price: number }
  | { type: "hours"; days: Weekday[]; from: number; to: number }
  | { type: "close"; days: Weekday[] }
  | { type: "staff"; count: number }
  | { type: "stock"; product: string; percent: number }
  | { type: "addProduct"; name: string; price: number; unitCost: number }
  | { type: "removeProduct"; product: string };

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

export type LeaveReason = "price" | "queue" | "soldout" | "closed" | "missing";

export interface Visit {
  customer: Customer;
  bought: boolean;
  reason?: LeaveReason;
  /** True when this person only came because of a lower price. */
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
}

export interface DayTotals {
  served: number;
  revenue: number;
  goodsCost: number;
  wasteCost: number;
  wages: number;
  fixed: number;
  profit: number;
  waitSeconds: number;
  lost: Record<LeaveReason, number>;
  gained: number;
}

export interface DayResult extends DayTotals {
  visits: Visit[];
}
