import { z } from "zod";
import { businessSchema } from "@/ask/business";
import { readQuestion } from "@/server/ai";
import { aiContext } from "@/server/context";
import { route } from "@/server/http";

const input = z.object({
  text: z.string().trim().min(3, "Type the change you are thinking about").max(200),
  business: businessSchema,
});
export const POST = route(input, async ({ text, business }, request) =>
  readQuestion(await aiContext(request), text, business),
);
