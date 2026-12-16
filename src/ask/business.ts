import { z } from "zod";
import type { Business, Weekday } from "@/engine";
import { GOODS_KINDS, type ShopStyle } from "@/insight/style";

const amount = z.number().finite().min(0).max(1_000_000);
const name = z.string().trim().min(1).max(60);
const weekday = z
  .number()
  .int()
  .min(0)
  .max(6)
  .transform((d) => d as Weekday);

/** Limits for any business that arrives from outside: a form, a spreadsheet, a model or the network. */
export const businessSchema = z
  .object({
    name,
    kind: z.string().trim().min(1).max(40),
    currency: z.string().min(1).max(4),
    products: z
      .array(
        z.object({
          id: z.string().min(1).max(60),
          name,
          price: amount.positive(),
          refPrice: amount.positive(),
          unitCost: amount,
          share: z.number().min(0).max(10_000),
          serveSeconds: z.number().min(0).max(28_800),
          dailyStock: z.number().int().min(0).max(100_000).nullable(),
          isNew: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(24),
    demand: z.array(z.number().min(0).max(5_000)).length(7),
    hourShape: z.array(z.number().min(0).max(1)).length(24),
    open: z
      .array(
        z
          .object({ from: z.number().min(0).max(24), to: z.number().min(0).max(24) })
          .refine((h) => h.to > h.from)
          .nullable(),
      )
      .length(7),
    staff: z.object({
      count: z.number().int().min(1).max(12),
      wagePerHour: z.number().min(0).max(10_000),
      title: z.string().trim().min(1).max(30),
      byDay: z.array(z.number().int().min(1).max(12)).length(7).optional(),
    }),
    orderSeconds: z.number().min(0).max(3_600),
    itemsPerVisit: z.number().min(1).max(30),
    patienceMinutes: z.number().min(0.5).max(240),
    priceSensitivity: z.number().min(0.05).max(3),
    switchChance: z.number().min(0).max(1),
    fixedCostPerDay: amount,
    stayMinutes: z.number().min(0).max(480),
    seats: z.number().int().min(0).max(400),
    // Only a changed shop has these. Conversations send both shops.
    offers: z
      .array(
        z.object({
          product: z.string().min(1).max(60),
          percent: z.number().min(-90).max(300),
          days: z.array(weekday).max(7).optional(),
          from: z.number().min(0).max(24).optional(),
          to: z.number().min(0).max(24).optional(),
          group: z.string().max(30).optional(),
          share: z.number().min(0).max(1).optional(),
          twoForOne: z.boolean().optional(),
        }),
      )
      .max(16)
      .optional(),
    visitors: z.object({ change: z.number().min(-1).max(4), guessed: z.boolean() }).optional(),
    delivery: z
      .object({ orders: z.number().min(0).max(1), fee: z.number().min(0).max(1), guessed: z.boolean() })
      .optional(),
  })
  .refine((b) => new Set(b.products.map((p) => p.id)).size === b.products.length, "Two products have the same name")
  .refine((b) => b.open.some(Boolean), "The shop needs to open on at least one day") satisfies z.ZodType<Business>;

export const styleSchema = z.object({
  service: z.enum(["counter", "aisles", "chairs"]),
  floor: z.enum(["herringbone_parquet", "laminate_floor_02", "floor_tiles_06"]),
  backWall: z.enum(["long_white_tiles", "beige_wall_001", "whitewashed_brick", "oak_veneer_01"]),
  wallTint: z.string().regex(/^#[0-9a-f]{6}$/i),
  counter: z.enum(["oak_veneer_01", "natural_walnut_veneer", "marble_01"]),
  greenery: z.number().int().min(0).max(6),
  goods: z.enum(GOODS_KINDS).optional(),
}) satisfies z.ZodType<ShopStyle>;
