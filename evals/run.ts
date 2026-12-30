// Scores how well questions become tests. Run: pnpm evals
// The built-in rules always run. With GEMINI_API_KEY in .env.local the AI reader is scored on the same questions.
import fs from "node:fs";
import { SAMPLES } from "../src/engine";
import { parseQuestion } from "../src/ask/parse";
import { readQuestion } from "../src/server/ai";
import { openDb } from "../src/server/db";
import { gemini } from "../src/server/gemini";
import {
  BLIND,
  BLIND2,
  BLIND3,
  BLIND4,
  BLIND5,
  BLIND6,
  BLIND7,
  CASES,
  FRESH,
  HELD_OUT,
  matches,
  MISREAD,
  OWNERS,
  REVIEWED,
  type Case,
} from "./questions";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no local settings */
}
type Read = (c: Case) => Promise<{ ok: boolean; changes?: unknown; source?: string }>;
interface Score {
  right: number;
  declined: number;
  wrong: number;
  total: number;
  /** How many the model itself answered. The rest fell back to the rules. */ byModel?: number;
}

async function score(name: string, cases: Case[], read: Read, model = false): Promise<Score> {
  const s: Score = { right: 0, declined: 0, wrong: 0, total: cases.length, ...(model ? { byModel: 0 } : {}) };
  for (const c of cases) {
    const r = await read(c);
    // A model that fails every time would otherwise score as well as the rules that stand in for it.
    if (s.byModel !== undefined) {
      if (r.source !== "model") {
        console.log(`  no answer  ${c.ask}`);
        continue;
      }
      s.byModel++;
    }
    const got = r.ok ? (r.changes as never) : null;
    if (matches(got, c.want)) s.right++;
    else {
      // Asking again is a small annoyance. Testing the wrong thing is a real error.
      if (got === null) s.declined++;
      else s.wrong++;
      console.log(`  ${got === null ? "asked again" : "WRONG"}  ${c.ask}\n     got ${JSON.stringify(got)}`);
    }
  }
  console.log(
    `${name}: ${s.right}/${s.total} right, ${s.declined} asked again, ${s.wrong} wrong${model ? `, ${s.byModel} answered by the model` : ""}\n`,
  );
  return s;
}

const rules: Read = async (c) => parseQuestion(c.ask, SAMPLES[c.shop]!);
const SETS: [name: string, cases: Case[]][] = [
  ["main", CASES],
  ["messy", HELD_OUT],
  ["tricky", MISREAD],
  ["fresh", FRESH],
  ["owners", OWNERS],
  ["blind", BLIND],
  ["blind2", BLIND2],
  ["blind3", BLIND3],
  ["blind4", BLIND4],
  ["blind5", BLIND5],
  ["blind6", BLIND6],
  ["blind7", BLIND7],
  ["reviewed", REVIEWED],
];
const out: Record<string, Score> = {};
for (const [name, cases] of SETS) out[`rules, ${name} set`] = await score(`Rules, ${name} set`, cases, rules);

const model = gemini();
if (model) {
  const ctx = { db: await openDb(undefined, null), model };
  // Free limits are per minute, so go slowly.
  const ai: Read = async (c) => {
    await new Promise((r) => setTimeout(r, 4500));
    return readQuestion({ ...ctx, visitor: c.ask }, c.ask, SAMPLES[c.shop]!);
  };
  for (const [name, cases] of SETS)
    out[`${model.name}, ${name} set`] = await score(`${model.name}, ${name} set`, cases, ai, true);
} else console.log("No GEMINI_API_KEY, so only the rules were scored.");

const before = JSON.parse(fs.readFileSync("data/question-scores.json", "utf8")) as { firstRun: unknown };
fs.writeFileSync(
  "data/question-scores.json",
  JSON.stringify(
    {
      scores: out,
      note: "The rules were improved using every set, so only the first run of each was on unseen questions. The tricky and reviewed sets were collected because the rules got them wrong. The seven blind sets were written separately, without seeing the rules, and each first score was taken before the rules learned from it.",
      firstRun: before.firstRun,
    },
    null,
    2,
  ) + "\n",
);
// A question that is quietly misread is the one mistake that must never come back.
if (Object.entries(out).some(([name, s]) => name.startsWith("rules") && s.wrong > 0)) process.exitCode = 1;
