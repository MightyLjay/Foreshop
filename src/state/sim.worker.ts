import { simulate, sweep, typicalDay, type Business, type Change, type DayStory, type Outcome, type SweepPoint, type Weekday } from "@/engine";

export type Job =
  | { id: number; kind: "day"; business: Business; changes: Change[]; weekday?: Weekday }
  | { id: number; kind: "test"; business: Business; changes: Change[] }
  | { id: number; kind: "sweep"; business: Business; lever: "price" | "staff" };
export type Answer =
  | { id: number; kind: "day"; story: DayStory }
  | { id: number; kind: "test"; outcome: Outcome }
  | { id: number; kind: "sweep"; points: SweepPoint[] }
  | { id: number; kind: "error"; message: string };

export function run(job: Job): Answer {
  const { id, business } = job;
  if (job.kind === "day") return { id, kind: "day", story: typicalDay(business, job.changes, job.weekday) };
  if (job.kind === "test") return { id, kind: "test", outcome: simulate(business, { title: "", changes: job.changes }) };
  const points = job.lever === "price"
    ? sweep(business, [-15, -10, -5, 0, 5, 10, 15], (v) => (v ? [{ type: "price", product: "all", percent: v }] : []))
    : sweep(business, [-2, -1, 0, 1, 2].map((d) => business.staff.count + d).filter((n) => n >= 1), (v) => (v === business.staff.count ? [] : [{ type: "staff", count: v }]));
  return { id, kind: "sweep", points };
}

if (typeof self !== "undefined" && "postMessage" in self && typeof (self as { document?: unknown }).document === "undefined") {
  self.onmessage = (e: MessageEvent<Job>) => {
    let answer: Answer;
    try { answer = run(e.data); } catch (err) { answer = { id: e.data.id, kind: "error", message: err instanceof Error ? err.message : "The test could not run" }; }
    (self as unknown as Worker).postMessage(answer);
  };
}
