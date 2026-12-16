import { z } from "zod";

export class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const MAX_BODY = 400_000;

/** Reads the request piece by piece and stops as soon as it is too big, so a huge one never fills the memory. */
async function readBody(request: Request): Promise<string> {
  const tooBig = () => new Refused(413, "That is too much data for one request");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw tooBig();
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0,
    text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => {});
      throw tooBig();
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Browsers always name the page a request came from. Anything from another site is turned away. */
function sameSite(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Wraps a route: checks the sender, the size and the shape of the request, and keeps error details private. */
export function route<T, P = Record<string, never>>(
  schema: z.ZodType<T> | null,
  run: (input: T, request: Request, params: P) => Promise<unknown>,
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      let input = undefined as T;
      if (request.method !== "GET" && !sameSite(request)) throw new Refused(403, "This request came from another site");
      if (schema) {
        const body = await readBody(request);
        let json: unknown;
        try {
          json = JSON.parse(body);
        } catch {
          throw new Refused(400, "The request could not be read");
        }
        const parsed = schema.safeParse(json);
        if (!parsed.success)
          throw new Refused(400, parsed.error.issues[0]?.message ?? "Some details are missing or not valid");
        input = parsed.data;
      }
      const out = await run(input, request, (await context?.params) ?? ({} as P));
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof Refused) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500 });
    }
  };
}
