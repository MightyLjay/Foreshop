import { z } from "zod";
import { designShop } from "@/server/design";
import { aiContext } from "@/server/context";
import { route } from "@/server/http";

const input = z.object({
  text: z.string().trim().min(3, "Describe your shop in a few words").max(600),
  currency: z.string().min(1).max(4),
});
export const POST = route(input, async ({ text, currency }, request) =>
  designShop(await aiContext(request), text, currency),
);
