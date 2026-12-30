import { z } from "zod";
import { ANSWERS, LEAVE_REASONS, RIVAL_NEWS, type Outcome } from "@/engine";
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
  won: n.optional(),
});
const range = z.object({ low: n, likely: n, high: n });
const effect = z.object({
  after: week,
  profitChange: range,
  revenueChange: range,
  servedChange: range,
  chanceBetter: n.min(0).max(1),
});
const answer = z.enum(ANSWERS);
const input = z.object({
  business: businessSchema,
  changes: changesSchema,
  outcome: effect.extend({
    before: week,
    futures: n.int().min(1).max(1000),
    rival: z
      .object({
        decision: z.boolean(),
        news: z.enum(RIVAL_NEWS),
        answer,
        noticed: z.boolean(),
        choices: z.array(z.object({ kind: answer, gain: n, yours: n })).max(ANSWERS.length),
        sure: n.min(0).max(1),
        first: effect.optional(),
        still: week.nullable(),
        decided: week,
        answered: week,
      })
      .optional(),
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
