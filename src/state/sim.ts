import type { Draft } from "@/insight/draft";
import type { Option } from "@/insight/find";
import type { AnswerKind, Belief, Business, Change, DayStory, Outcome, Weekday, WeekNumbers } from "@/engine";
import type { Answer, Job } from "./sim.worker";

/** Runs simulations off the main thread, so the 3D street never stutters while it thinks. */
let worker: Worker | null = null;
let next = 1;
const waiting = new Map<number, { done: (a: Answer) => void; fail: (e: Error) => void }>();

function send(job: Job): Promise<Answer> {
  if (!worker) {
    worker = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Answer>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.kind === "error") w?.fail(new Error(e.data.message));
      else w?.done(e.data);
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.fail(new Error("The simulation stopped unexpectedly"));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((done, fail) => {
    waiting.set(job.id, { done, fail });
    worker?.postMessage(job);
  });
}

/** One day to watch. With an answer, the rival gives it halfway through the day. */
export async function playDay(
  business: Business,
  changes: Change[],
  weekday?: Weekday,
  answer?: AnswerKind,
): Promise<DayStory> {
  const a = await send({ id: next++, kind: "day", business, changes, weekday, answer });
  if (a.kind !== "day") throw new Error("Unexpected answer");
  return a.story;
}
/** Turns an owner's description into a running shop, with an average week to check it against. */
export async function buildShop(draft: Draft): Promise<{ business: Business; story: DayStory; week: WeekNumbers }> {
  const a = await send({ id: next++, kind: "build", draft });
  if (a.kind !== "build") throw new Error("Unexpected answer");
  return a;
}
export async function runTest(business: Business, changes: Change[], belief?: Belief | null): Promise<Outcome> {
  const a = await send({ id: next++, kind: "test", business, changes, belief });
  if (a.kind !== "test") throw new Error("Unexpected answer");
  return a.outcome;
}
/** A quicker test for comparing many choices. */
export async function tryOption(
  business: Business,
  changes: Change[],
  belief?: Belief | null,
): Promise<NonNullable<Option["result"]>> {
  const a = await send({ id: next++, kind: "try", business, changes, belief });
  if (a.kind !== "try") throw new Error("Unexpected answer");
  return a.result;
}
