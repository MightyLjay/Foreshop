// Scores how well questions become tests. Run: pnpm evals
// The built-in rules always run. With GEMINI_API_KEY in .env.local the AI reader is scored on the same questions.
import fs from "node:fs";
import { SAMPLES } from "../src/engine";
import { parseQuestion } from "../src/ask/parse";
import { readQuestion } from "../src/server/ai";
import { openDb } from "../src/server/db";
import { gemini } from "../src/server/gemini";
import { CASES, FRESH, HELD_OUT, matches, MISREAD, type Case } from "./questions";

try { process.loadEnvFile(".env.local"); } catch { /* no local settings */ }
type Read = (c: Case) => Promise<{ ok: boolean; changes?: unknown; source?: string }>;
interface Score { right: number; declined: number; wrong: number; total: number }

async function score(name: string, cases: Case[], read: Read): Promise<Score> {
  const s: Score = { right: 0, declined: 0, wrong: 0, total: cases.length };
  for (const c of cases) {
    const r = await read(c);
    const got = r.ok ? (r.changes as never) : null;
    if (matches(got, c.want)) s.right++;
    else {
      // Asking again is a small annoyance. Testing the wrong thing is a real error.
      if (got === null) s.declined++; else s.wrong++;
      console.log(`  ${got === null ? "asked again" : "WRONG"}  ${c.ask}\n     got ${JSON.stringify(got)}`);
    }
  }
  console.log(`${name}: ${s.right}/${s.total} right, ${s.declined} asked again, ${s.wrong} wrong\n`);
  return s;
}

const rules: Read = async (c) => parseQuestion(c.ask, SAMPLES[c.shop]!);
const out: Record<string, Score> = {
  "rules, main set": await score("Rules, main set", CASES, rules),
  "rules, messy set": await score("Rules, messy set", HELD_OUT, rules),
  "rules, tricky set": await score("Rules, tricky set", MISREAD, rules),
  "rules, fresh set": await score("Rules, fresh set", FRESH, rules),
};
const model = gemini();
if (model) {
  const ctx = { db: await openDb(undefined, null), model, visitor: "evals" };
  // Free limits are per minute, so go slowly.
  const ai: Read = async (c) => { await new Promise((r) => setTimeout(r, 4500)); return readQuestion({ ...ctx, visitor: c.ask }, c.ask, SAMPLES[c.shop]!); };
  out[`${model.name}, main set`] = await score(`${model.name}, main set`, CASES, ai);
  out[`${model.name}, messy set`] = await score(`${model.name}, messy set`, HELD_OUT, ai);
  out[`${model.name}, tricky set`] = await score(`${model.name}, tricky set`, MISREAD, ai);
  out[`${model.name}, fresh set`] = await score(`${model.name}, fresh set`, FRESH, ai);
} else console.log("No GEMINI_API_KEY, so only the rules were scored.");
fs.writeFileSync("data/question-scores.json", JSON.stringify({ scores: out, note: "The rules were improved using every set, so only the first run of each was on unseen questions. The tricky set was collected because the rules got all of it wrong.", firstRun: { main: { right: 57, total: 61 }, messy: { right: 9, total: 24 }, tricky: { right: 0, total: 25 }, fresh: { right: 20, total: 26 } } }, null, 2) + "\n");
