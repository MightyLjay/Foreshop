import { date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Belief, Business, Change, Outcome } from "@/engine";
import type { Explanation } from "@/insight";
import type { Draft } from "@/insight/draft";
import type { ShopStyle } from "@/insight/style";
import type { Actual } from "@/insight/reality";

const when = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
export type Role = "owner" | "viewer";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  password: text("password").notNull(),
  createdAt: when("created_at").notNull().defaultNow(),
});
export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: when("expires_at").notNull(),
  createdAt: when("created_at").notNull().defaultNow(),
});
export const shops = pgTable("shops", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  draft: jsonb("draft").$type<Draft>().notNull(),
  business: jsonb("business").$type<Business>().notNull(),
  style: jsonb("style").$type<ShopStyle>().notNull(),
  priceBelief: jsonb("price_belief").$type<Belief>(),
  createdAt: when("created_at").notNull().defaultNow(),
  updatedAt: when("updated_at").notNull().defaultNow(),
});
export const members = pgTable(
  "members",
  {
    shopId: uuid("shop_id").notNull(),
    userId: uuid("user_id").notNull(),
    role: text("role").$type<Role>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.shopId, t.userId] })],
);
export const invites = pgTable("invites", {
  token: text("token").primaryKey(),
  shopId: uuid("shop_id").notNull(),
  role: text("role").$type<Role>().notNull(),
  expiresAt: when("expires_at").notNull(),
  usedAt: when("used_at"),
});
export const decisions = pgTable("decisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  shopId: uuid("shop_id").notNull(),
  question: text("question").notNull(),
  changes: jsonb("changes").$type<Change[]>().notNull(),
  business: jsonb("business").$type<Business>().notNull(),
  outcome: jsonb("outcome").$type<Outcome>().notNull(),
  explanation: jsonb("explanation").$type<Explanation>().notNull(),
  actual: jsonb("actual").$type<Actual>(),
  createdBy: uuid("created_by"),
  createdAt: when("created_at").notNull().defaultNow(),
});
export const reports = pgTable("reports", {
  token: text("token").primaryKey(),
  decisionId: uuid("decision_id").notNull(),
  createdAt: when("created_at").notNull().defaultNow(),
});
export const aiCache = pgTable("ai_cache", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  createdAt: when("created_at").notNull().defaultNow(),
});
export const usage = pgTable(
  "usage",
  {
    bucket: text("bucket").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bucket, t.day] })],
);
