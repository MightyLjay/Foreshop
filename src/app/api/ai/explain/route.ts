import { z } from "zod";
import { LEAVE_REASONS, type Outcome } from "@/engine";
import { businessSchema } from "@/ask/business";
import { changesSchema, checkChanges } from "@/ask/schema";
import { explainResult } from "@/server/ai";
import { aiContext } from "@/server/context";
import { Refused, route } from "@/server/http";

const n = z.number().finite();
const week = z.object({
  profit: n,
  revenue: n,
  served: n,
  gained: n,
  moved: n,
  waitMinutes: n,
  goodsCost: n,
  prepaid: n.default(0),
  wasteCost: n,
  wages: n,
  fixed: n,
  lost: z.record(z.enum(LEAVE_REASONS), n),
});
const range = z.object({ low: n, likely: n, high: n });
const input = z.object({
  business: businessSchema,
  changes: changesSchema,
  outcome: z.object({
    before: week,
    after: week,
    profitChange: range,
    revenueChange: range,
    servedChange: range,
    chanceBetter: n.min(0).max(1),
    futures: n.int().min(1).max(1000),
  }),
});
export const POST = route(input, async ({ business, changes, outcome }, request) => {
  const checked = checkChanges(business, changes);
  if ("problem" in checked) throw new Refused(400, checked.problem);
  return explainResult(await aiContext(request), business, changes, {
    ...outcome,
    spread: [],
    seed: 0,
    scenario: { title: "", changes },
  } satisfies Outcome);
});
