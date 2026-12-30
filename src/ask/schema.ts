import { z } from "zod";
import { MAX_STAFF, RIVAL_NEWS, VISITOR_CAUSES, type Business, type Change, type Weekday } from "@/engine";

const day = z
  .number()
  .int()
  .min(0)
  .max(6)
  .transform((d) => d as Weekday);
const days = z.array(day).min(1).max(7);
const percent = z.number().min(-90, "A price cannot drop by more than 90%").max(300, "Try a rise of 300% or less");
const price = z
  .number("What should it cost?")
  .positive("What should it cost?")
  .max(100_000, "That price is too high to test");
const product = z.string().min(1).max(60);
const hour = z
  .number()
  .min(0, "Give a time between midnight and midnight")
  .max(24, "Give a time between midnight and midnight");
const crew = z
  .number()
  .int()
  .min(1, "Somebody has to be on shift")
  .max(MAX_STAFF, `Foreshop can test up to ${MAX_STAFF} people on shift`);
const sum = z.number().min(0).max(1_000_000, "That amount is too high to test");
const guessed = z.boolean().optional();

export const changeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("price"), product, percent }),
  z.object({ type: z.literal("priceTo"), product, price }),
  z
    .object({ type: z.literal("hours"), days, from: hour, to: hour })
    .refine((c) => c.to > c.from, "Closing time must be after opening time"),
  z.object({ type: z.literal("close"), days }),
  z.object({ type: z.literal("staff"), count: crew }),
  z.object({ type: z.literal("staffOn"), days, count: crew }),
  z.object({ type: z.literal("stock"), product, percent }),
  z.object({
    type: z.literal("addProduct"),
    name: z.string().trim().min(1).max(40),
    price,
    unitCost: z.number().min(0).max(100_000),
  }),
  z.object({ type: z.literal("removeProduct"), product }),
  z
    .object({
      type: z.literal("offer"),
      product,
      percent,
      days: days.optional(),
      from: hour.optional(),
      to: hour.optional(),
      group: z.string().trim().min(1).max(30).optional(),
      share: z.number().min(0.01).max(1).optional(),
      twoForOne: z.boolean().optional(),
      guessed,
    })
    .refine(
      (c) => (c.from === undefined) === (c.to === undefined) && (c.from === undefined || c.to! > c.from),
      "An offer has to end after it starts",
    ),
  z.object({
    type: z.literal("visitors"),
    percent: z
      .number()
      .min(-90, "That would leave almost nobody to simulate")
      .max(100, "Foreshop can test up to twice as many customers"),
    because: z.enum(VISITOR_CAUSES),
    guessed,
  }),
  z.object({
    type: z.literal("spend"),
    amount: sum.positive(),
    per: z.enum(["week", "month", "once"]),
    on: z.string().trim().min(1).max(40),
  }),
  z.object({ type: z.literal("wage"), perHour: z.number().min(0).max(10_000, "That wage is too high to test") }),
  z.object({ type: z.literal("rent"), perWeek: z.number().min(-1_000_000).max(1_000_000) }),
  z.object({ type: z.literal("unitCost"), product, percent: z.number().min(-90).max(500) }),
  z.object({ type: z.literal("seats"), count: z.number().int().min(0).max(200, "Foreshop can test up to 200 seats") }),
  z.object({ type: z.literal("speed"), percent: z.number().min(5).max(80, "Orders cannot get more than 80% faster") }),
  z.object({
    type: z.literal("delivery"),
    orders: z.number().min(1).max(100),
    fee: z.number().min(0).max(60),
    guessed,
  }),
  z.object({
    type: z.literal("rival"),
    news: z.enum(RIVAL_NEWS),
    price: z
      .number()
      .min(-60, "Foreshop can test a rival that is up to 60% cheaper")
      .max(100, "Foreshop can test a rival that is up to twice as expensive"),
    walk: z.number().min(0).max(30, "A shop more than half an hour away is hardly a rival"),
    closes: hour.positive().optional(),
    staff: crew.optional(),
    guessed,
  }),
]);
export const changesSchema = z.array(changeSchema).min(1).max(16);
/** Sliders write the question themselves, and sixteen changes take more words than a person would type. */
export const LONGEST_QUESTION = 1500;

/**
 * Last gate before the simulator. Whoever wrote the changes, a person, a rule or a language model,
 * they must name real products and actually change something.
 */
export function checkChanges(b: Business, raw: unknown): { changes: Change[] } | { problem: string } {
  const parsed = changesSchema.safeParse(raw);
  if (!parsed.success) {
    // Our own messages are written for people. The library's are not.
    const said = parsed.error.issues[0]?.message ?? "";
    return {
      problem:
        /^(Invalid|Too|Expected|Unrecognized|Required)/.test(said) || !said
          ? "Foreshop could not turn that into a change it can test"
          : said,
    };
  }
  const ids = new Set(b.products.map((p) => p.id));
  for (const c of parsed.data) {
    if ("product" in c && c.product !== "all" && !ids.has(c.product))
      return { problem: `This shop does not sell ${c.product.replace(/-/g, " ")}` };
    if (c.type === "removeProduct" && c.product === "all")
      return { problem: "The shop needs to sell at least one thing" };
    if (
      c.type === "stock" &&
      !b.products.some((p) => p.dailyStock !== null && (c.product === "all" || c.product === p.id))
    ) {
      return { problem: "That is made to order, so there is no daily amount to change" };
    }
    if (c.type === "offer" && c.percent === 0)
      return { problem: "How much should the price change? For example “10% off”." };
  }
  if (parsed.data.filter((c) => c.type === "rival").length > 1)
    return { problem: "Foreshop can simulate one rival at a time" };
  if (parsed.data.filter((c) => c.type === "removeProduct").length >= b.products.length)
    return { problem: "The shop needs to sell at least one thing" };
  return { changes: parsed.data };
}
