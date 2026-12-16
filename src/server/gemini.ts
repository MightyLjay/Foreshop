import { z } from "zod";

/** Where the model is asked. Swappable, so tests never touch the network. */
export interface Model {
  name: string;
  ask: (system: string, user: string, schema: object, temperature?: number) => Promise<unknown>;
}

const reply = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })),
        }),
      }),
    )
    .min(1),
});
/** The page stops waiting after 15 seconds, so both models together have to answer before that. */
const TIMEOUTS = [8_000, 5_000];

/**
 * The free tier may use requests to improve Google's products, so callers must never send names,
 * emails or anything else that identifies a person.
 */
export function gemini(
  key = process.env.GEMINI_API_KEY,
  names = [process.env.GEMINI_MODEL ?? "gemini-3.8-flash", process.env.GEMINI_FALLBACK ?? "gemini-3.5-flash-lite"],
  fetcher: typeof fetch = fetch,
): Model | null {
  if (!key) return null;
  return {
    name: names[0]!,
    async ask(system, user, schema, temperature = 0.2) {
      let last: Error = new Error("No model answered");
      for (const [i, name] of names.entries()) {
        try {
          const r = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${name}:generateContent`, {
            method: "POST",
            signal: AbortSignal.timeout(TIMEOUTS[i] ?? 5_000),
            headers: { "content-type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: "user", parts: [{ text: user }] }],
              generationConfig: {
                temperature,
                maxOutputTokens: 4096,
                responseMimeType: "application/json",
                responseSchema: schema,
              },
            }),
          });
          if (!r.ok) throw new Error(`${name} answered ${r.status}`);
          const text = reply
            .parse(await r.json())
            .candidates[0]!.content.parts.filter((p) => !p.thought)
            .map((p) => p.text ?? "")
            .join("");
          return JSON.parse(text) as unknown;
        } catch (e) {
          last = e instanceof Error ? e : new Error(String(e));
        }
      }
      throw last;
    },
  };
}
