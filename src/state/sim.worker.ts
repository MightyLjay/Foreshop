import { toBusiness, type Draft } from "@/insight/draft";
import { spreadFor } from "@/insight/reality";
import { scoreOf, type Option } from "@/insight/find";
import {
  rivalOf,
  simulate,
  typicalDay,
  type AnswerKind,
  type Belief,
  type Business,
  type Change,
  type DayStory,
  type Outcome,
  type Weekday,
  type WeekNumbers,
} from "@/engine";

export type Job =
  | { id: number; kind: "day"; business: Business; changes: Change[]; weekday?: Weekday; answer?: AnswerKind }
  | { id: number; kind: "test"; business: Business; changes: Change[]; belief?: Belief | null }
  | { id: number; kind: "build"; draft: Draft }
  | { id: number; kind: "try"; business: Business; changes: Change[]; belief?: Belief | null };
export type Answer =
  | { id: number; kind: "day"; story: DayStory }
  | { id: number; kind: "test"; outcome: Outcome }
  | { id: number; kind: "build"; business: Business; story: DayStory; week: WeekNumbers }
  | { id: number; kind: "try"; result: NonNullable<Option["result"]> }
  | { id: number; kind: "error"; message: string };

export function run(job: Job): Answer {
  const { id } = job;
  if (job.kind === "build") {
    const business = toBusiness(job.draft);
    return {
      id,
      kind: "build",
      business,
      story: typicalDay(business, []),
      week: simulate(business, { title: "", changes: [] }, { futures: 24 }).before,
    };
  }
  const { business } = job;
  if (job.kind === "day")
    return { id, kind: "day", story: typicalDay(business, job.changes, job.weekday, undefined, job.answer) };
  if (job.kind === "test")
    return {
      id,
      kind: "test",
      outcome: simulate(business, { title: "", changes: job.changes }, { spread: spreadFor(job.belief) }),
    };
  // Enough futures to rank many choices quickly. Choosing one runs the full test. A rival's answers cost extra time.
  const { futures, weeks } = rivalOf(job.changes) ? { futures: 40, weeks: 1 } : { futures: 60, weeks: 2 };
  return {
    id,
    kind: "try",
    result: scoreOf(
      simulate(business, { title: "", changes: job.changes }, { futures, weeks, spread: spreadFor(job.belief) }),
    ),
  };
}

if (
  typeof self !== "undefined" &&
  "postMessage" in self &&
  typeof (self as { document?: unknown }).document === "undefined"
) {
  self.onmessage = (e: MessageEvent<Job>) => {
    let answer: Answer;
    try {
      answer = run(e.data);
    } catch (err) {
      answer = { id: e.data.id, kind: "error", message: err instanceof Error ? err.message : "The test could not run" };
    }
    (self as unknown as Worker).postMessage(answer);
  };
}
