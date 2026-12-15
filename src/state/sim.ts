import type { Business, Change, DayStory, Outcome, SweepPoint, Weekday } from "@/engine";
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
      if (e.data.kind === "error") w?.fail(new Error(e.data.message)); else w?.done(e.data);
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.fail(new Error("The simulation stopped unexpectedly"));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((done, fail) => { waiting.set(job.id, { done, fail }); worker?.postMessage(job); });
}

export async function playDay(business: Business, changes: Change[], weekday?: Weekday): Promise<DayStory> {
  const a = await send({ id: next++, kind: "day", business, changes, weekday });
  if (a.kind !== "day") throw new Error("Unexpected answer");
  return a.story;
}
export async function runTest(business: Business, changes: Change[]): Promise<Outcome> {
  const a = await send({ id: next++, kind: "test", business, changes });
  if (a.kind !== "test") throw new Error("Unexpected answer");
  return a.outcome;
}
export async function runSweep(business: Business, lever: "price" | "staff"): Promise<SweepPoint[]> {
  const a = await send({ id: next++, kind: "sweep", business, lever });
  if (a.kind !== "sweep") throw new Error("Unexpected answer");
  return a.points;
}
