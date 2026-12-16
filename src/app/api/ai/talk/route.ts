import { z } from "zod";
import { LEAVE_REASONS, type Visit } from "@/engine";
import { businessSchema } from "@/ask/business";
import { talk } from "@/server/ai";
import { aiContext } from "@/server/context";
import { route } from "@/server/http";

const n = z.number().finite();
const visit = z.object({
  customer: z.object({
    id: n,
    seed: n,
    arrival: n,
    threshold: n,
    patience: n,
    switchDraw: n,
    extraDraw: n,
    speed: n,
    stay: n,
  }),
  bought: z.boolean(),
  reason: z.enum(LEAVE_REASONS).optional(),
  isNew: z.boolean(),
  wanted: z.string().max(60),
  items: z.array(z.string().max(60)).max(60),
  spent: n,
  arrive: n,
  serveStart: n,
  serveEnd: n,
  leave: n,
  server: n,
}) satisfies z.ZodType<Visit>;
const input = z.object({
  message: z.string().trim().min(1).max(300),
  history: z.array(z.object({ from: z.enum(["you", "them"]), text: z.string().max(400) })).max(20),
  scene: z.object({
    persona: z.object({
      name: z.string().max(30),
      traits: z.array(z.string().max(60)).max(4),
      patienceMinutes: n,
      keen: n,
    }),
    business: businessSchema,
    changed: businessSchema.nullable(),
    today: visit.nullable(),
    change: visit.nullable(),
    side: z.enum(["today", "change"]),
  }),
});
export const POST = route(input, async ({ scene, history, message }, request) =>
  talk(await aiContext(request), scene, history, message),
);
