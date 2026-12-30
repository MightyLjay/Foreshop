import { beforeAll, describe, expect, it } from "vitest";
import { plainReply, type Scene } from "@/ask/characters";
import { parseQuestion } from "@/ask/parse";
import { checkChanges } from "@/ask/schema";
import { applyChanges, SAMPLES, simulate, twinOf, typicalDay, type Change } from "@/engine";
import { brief, explain, facts, inventedNumbers, personaOf, visitStory } from "@/insight";
import { explainResult, readQuestion, talk, type Context } from "@/server/ai";
import type { Db } from "@/server/db";
import { testDb } from "./db";
import { gemini, type Model } from "@/server/gemini";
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
} from "../evals/questions";

const cafe = SAMPLES.cafe!;
const EVERY = [
  CASES,
  HELD_OUT,
  MISREAD,
  FRESH,
  OWNERS,
  BLIND,
  BLIND2,
  BLIND3,
  BLIND4,
  BLIND5,
  BLIND6,
  BLIND7,
  REVIEWED,
].flat();
const raise: Change[] = [{ type: "price", product: "all", percent: 10 }];
const outcome = simulate(cafe, { title: "", changes: raise }, { futures: 40 });
let db: Db;
let visitor = 0;
beforeAll(async () => {
  db = await testDb();
});

/** A stand-in model that answers whatever the test says, and records what it was asked. */
function fake(answer: unknown | (() => unknown)) {
  const calls: string[] = [];
  const model: Model = {
    name: `fake-${++visitor}`,
    ask: async (_s, user) => {
      calls.push(user);
      return typeof answer === "function" ? (answer as () => unknown)() : answer;
    },
  };
  const ctx: Context = { db, model, visitor: `visitor-${visitor}` };
  return { ctx, calls };
}

describe("reading questions without AI", () => {
  it("reads every question in all sets", () => {
    for (const c of EVERY) {
      const r = parseQuestion(c.ask, SAMPLES[c.shop]!);
      expect(matches(r.ok ? r.changes : null, c.want), c.ask).toBe(true);
    }
  });
  it("stays quick on long and repetitive text", () => {
    const parts = ["monday to ", "mon and tue 9 to 12 ", "a ", "stick 5% on ", "everything else ", "1 ", "and ", ", "];
    parts.push(
      "add matcha ",
      "since ",
      "charge 5 ",
      "5% of my customers ",
      "the last hour ",
      "two for one ",
      "$5 and ",
    );
    for (const a of parts)
      for (const z of parts) {
        const ask = (a + z).repeat(60).slice(0, 300),
          start = performance.now();
        parseQuestion(ask, cafe);
        expect(performance.now() - start, ask).toBeLessThan(1500);
      }
  });
  it("leaves days that already end earlier alone", () => {
    const b = { ...cafe, open: cafe.open.map((h, d) => (d === 6 ? { from: 8, to: 14 } : h)) };
    const hours = (q: string) => {
      const r = parseQuestion(q, b);
      return r.ok ? r.changes : r.message;
    };
    expect(hours("close at 4pm")).toEqual([{ type: "hours", days: [1, 2, 3, 4, 5], from: 8, to: 16 }]);
    expect(hours("close at 4pm on Saturdays")).toEqual([{ type: "hours", days: [6], from: 8, to: 16 }]);
    expect(hours("stay open until 7pm")).toEqual([{ type: "hours", days: [1, 2, 3, 4, 5, 6], from: 8, to: 19 }]);
  });
  it("says what it cannot test instead of testing something else", () => {
    for (const [q, reason] of [
      ["hire 2 more baristas on Saturday mornings", /whole days/],
      ["close for lunch from 12 to 1", /middle of the day/],
      ["should I open a second branch", /another location/],
      ["5% off everything tomorrow", /holiday or a short offer/],
      ["both baristas quit", /nobody on shift/],
      ["hire more people", /How many more/],
      ["raise prices 5% and start a podcast", /podcast/],
    ] as const) {
      const r = parseQuestion(q, cafe);
      expect(r.ok ? JSON.stringify(r.changes) : r.message, q).toMatch(reason);
    }
  });
  it("survives nonsense", () => {
    for (const t of [
      "",
      "?",
      "%%%%",
      "raise",
      "to to to",
      "🥐🥐🥐",
      "1".repeat(200),
      "open at 99",
      "-5%",
      "hire 400 baristas",
    ])
      expect(() => parseQuestion(t, cafe)).not.toThrow();
  });
});

describe("asking before testing", () => {
  const read = (q: string) => parseQuestion(q, cafe);
  it("asks when a condition or an exception is not part of the test", () => {
    for (const q of [
      "raise coffee 5% but only if Costa closes",
      "10% off tea when they buy a coffee",
      "add matcha at 5 instead of croissants",
      "for members only, raise coffee prices by 5%",
      "pay 16 an hour unless the rent goes up",
      "hire a barista at 18 an hour",
      "hire one more barista for the first 50 people",
      "raise coffee prices by 5% but not if Costa closes",
      "raise coffee prices by 5% but not on weekends",
    ])
      expect(read(q), q).not.toMatchObject({ ok: true, sure: true });
    expect(read("we charge $5 an hour for wifi")).not.toMatchObject({ ok: true, changes: [{ type: "wage" }] });
    // Weather cannot be picked by a test, whatever the change it comes with.
    for (const q of ["add 8 seats but only if it rains", "put 4 tables outside but not if it rains"])
      expect(read(q), q).toMatchObject({ ok: false, message: expect.stringMatching(/some weather/) });
    // The reading offered is the right one, even when it still asks.
    expect(read("put 4 tables outside")).toMatchObject({
      ok: true,
      sure: false,
      changes: [{ type: "seats", count: 26 }],
    });
    expect(read("sales drop by 10%")).toMatchObject({
      ok: true,
      sure: false,
      changes: [{ type: "visitors", percent: -10 }],
    });
  });
  it("reads lists, corrections and what stays the same", () => {
    expect(read("Plan: - tea to 3.00 - close Mondays")).toMatchObject({
      ok: true,
      sure: true,
      changes: [
        { type: "priceTo", product: "tea", price: 3 },
        { type: "close", days: [1] },
      ],
    });
    expect(read("1. raise tea by 5% 2. close on Mondays")).toMatchObject({
      changes: [{ type: "price" }, { type: "close" }],
    });
    expect(read("tea up 10%, no sorry, 8%")).toMatchObject({
      changes: [{ type: "price", product: "tea", percent: 8 }],
    });
    expect(read("open at 7. Actually no, make that half past six")).toMatchObject({
      changes: [{ type: "hours", from: 6.5 }],
    });
    expect(read("tea stays, everything else up 5%")).toMatchObject({ ok: true, sure: true });
    expect((read("tea stays, everything else up 5%") as { changes: Change[] }).changes).toHaveLength(6);
  });
  it("goes straight ahead when every word was understood", () => {
    for (const q of [
      "raise all prices by 10%",
      "hire another barista",
      "open on Sundays from 10 to 4",
      "take 20% off everything from 2 to 4 pm",
    ])
      expect(read(q), q).toMatchObject({ ok: true, sure: true });
  });
  it("asks when a word, a product or a number was not used", () => {
    for (const q of ["raise all prices by 10% during the marathon", "raise the flat white by 5% and juggle 3 oranges"])
      expect(read(q), q).toMatchObject({ ok: true, sure: false });
  });
  it("asks when a day, a time, an amount or a count was not used", () => {
    for (const q of [
      "hire a barista at 18 an hour",
      "rent goes up 500",
      "raise tea by 5% on 3 counts",
      "a 2500 coffee machine that is 25% faster",
      "open 8 to 8 every day",
      "raise croissants by 30",
    ])
      expect(read(q), q).toMatchObject({ ok: true, sure: false });
  });
  it("says how it read an amount without a period", () => {
    expect(read("rent goes up 500")).toMatchObject({
      ok: true,
      sure: false,
      note: expect.stringContaining("for a month"),
    });
    expect(read("rent goes up 500 a month")).not.toHaveProperty("note");
  });
  it("does not ask about numbers that only repeat the change", () => {
    for (const q of [
      "raise tea from $2.80 to $3.20",
      "open sundays 10 to 3 with 2 people on",
      "my rent is going up 250 a month",
      "buy 9 get the 10th free for 40% of my customers",
      "close an hour earlier on fridays",
      "stay open 30 minutes longer",
      "bake 10 more croissants",
      "add 4 tables",
      "pay baristas 2 more an hour",
    ])
      expect(read(q), q).toMatchObject({ ok: true, sure: true });
  });
  it("asks when it filled in a number of its own", () =>
    expect(read("10% off for students")).toMatchObject({
      ok: true,
      sure: false,
      changes: [{ share: 0.15, guessed: true }],
    }));
  it("never misreads a question without asking first", () => {
    for (const c of EVERY) {
      const r = parseQuestion(c.ask, SAMPLES[c.shop]!);
      if (r.ok && r.sure) expect(matches(r.changes, c.want), c.ask).toBe(true);
    }
  });
  it("skips a part that is already true and says so", () =>
    expect(read("raise prices 10% and close Sundays")).toMatchObject({
      ok: true,
      changes: [{ type: "price" }],
      note: "The shop is already closed then.",
    }));
  it("offers a search when the question asks for the best choice", () => {
    expect(read("what is the best price for a croissant?")).toMatchObject({
      ok: false,
      goal: { find: "price", product: "croissant" },
    });
    expect(read("how many baristas do I need?")).toMatchObject({ goal: { find: "staff" } });
    expect(read("raise prices 5% or 10%")).toMatchObject({
      goal: { find: "compare", list: [{ changes: [{ percent: 5 }] }, { changes: [{ percent: 10 }] }] },
    });
  });
});

describe("the gate before the simulator", () => {
  it("rejects text made to fill up the page", () =>
    expect(checkChanges(cafe, [{ type: "price", product: "x".repeat(5000), percent: 5 }])).toHaveProperty("problem"));
  it("rejects products the shop does not sell", () =>
    expect(checkChanges(cafe, [{ type: "price", product: "pizza", percent: 5 }])).toHaveProperty("problem"));
  it("rejects impossible values", () => {
    for (const c of [
      { type: "staff", count: 0 },
      { type: "price", product: "all", percent: -100 },
      { type: "hours", days: [1], from: 18, to: 9 },
      { type: "close", days: [] },
      { type: "shell", cmd: "x" },
      "hello",
      null,
    ]) {
      expect(checkChanges(cafe, [c])).toHaveProperty("problem");
    }
  });
  it("does not let a shop remove everything it sells", () =>
    expect(
      checkChanges(
        cafe,
        cafe.products.map((p) => ({ type: "removeProduct", product: p.id })),
      ),
    ).toHaveProperty("problem"));
});

describe("AI question reader", () => {
  it("uses a valid answer", async () => {
    const { ctx } = fake({ understood: true, changes: [{ type: "staff", count: 4 }] });
    expect(await readQuestion(ctx, "let's be a big team", cafe)).toEqual({
      ok: true,
      changes: [{ type: "staff", count: 4 }],
      sure: false,
      source: "model",
    });
  });
  it("needs no confirmation when the rules and the model agree", async () => {
    const { ctx } = fake({ understood: true, changes: [{ type: "staff", count: 4 }] });
    expect(await readQuestion(ctx, "have 4 baristas", cafe)).toMatchObject({ ok: true, sure: true, source: "model" });
    const other = fake({ understood: true, changes: [{ type: "staff", count: 6 }] });
    expect(await readQuestion(other.ctx, "have 4 baristas", cafe)).toMatchObject({ ok: true, sure: false });
  });
  it("does not remember an answer that failed its checks", async () => {
    let turn = 0;
    const { ctx, calls } = fake(() =>
      turn++
        ? { understood: true, changes: [{ type: "staff", count: 3 }] }
        : { understood: true, changes: [{ type: "price", product: "latte", percent: 5 }] },
    );
    expect((await readQuestion(ctx, "an odd way to ask for one more", cafe)).source).toBe("rules");
    expect((await readQuestion(ctx, "an odd way to ask for one more", cafe)).source).toBe("model");
    expect(calls).toHaveLength(2);
  });
  it("falls back to the rules when the model names a product that does not exist", async () => {
    const { ctx } = fake({ understood: true, changes: [{ type: "price", product: "latte", percent: 5 }] });
    expect(await readQuestion(ctx, "raise all prices by 5%", cafe)).toMatchObject({
      ok: true,
      source: "rules",
      changes: [{ type: "price", product: "all", percent: 5 }],
    });
  });
  it("falls back when the model fails or returns rubbish", async () => {
    for (const bad of [
      () => {
        throw new Error("429");
      },
      "text",
      { changes: 5 },
      null,
    ]) {
      const { ctx } = fake(bad);
      expect((await readQuestion(ctx, "raise all prices by 5%", cafe)).source).toBe("rules");
    }
  });
  it("passes on a request for more detail", async () => {
    const { ctx } = fake({ understood: false, message: "How much should prices rise?", changes: [] });
    expect(await readQuestion(ctx, "raise prices", cafe)).toMatchObject({
      ok: false,
      message: "How much should prices rise?",
    });
  });
  it("asks the model once for the same question", async () => {
    const { ctx, calls } = fake({ understood: true, changes: [{ type: "staff", count: 3 }] });
    await readQuestion(ctx, "one more pair of hands", cafe);
    await readQuestion(ctx, "one more pair of hands", cafe);
    expect(calls).toHaveLength(1);
  });
  it("stops one visitor from using up the allowance", async () => {
    const { ctx, calls } = fake({ understood: true, changes: [{ type: "staff", count: 3 }] });
    for (let i = 0; i < 45; i++) await readQuestion(ctx, `hire one more barista please ${i}`, cafe);
    expect(calls).toHaveLength(40);
  });
  it("never sends the shop's name", async () => {
    const { ctx, calls } = fake({ understood: true, changes: [{ type: "staff", count: 3 }] });
    await readQuestion(ctx, "add staff", { ...cafe, name: "Secret Corner" });
    expect(calls.join()).not.toContain("Secret Corner");
  });
  it("works with no key at all", async () => {
    expect(gemini("")).toBeNull();
    expect((await readQuestion({ db, model: null, visitor: "x" }, "raise all prices by 5%", cafe)).ok).toBe(true);
  });
});

describe("explanations", () => {
  const given = brief(outcome, cafe, raise);
  it("only contain numbers from the results", () => {
    const e = explain(outcome, cafe, raise);
    expect(inventedNumbers(e.reasons.join(" "), { given, e: e.headline, likely: outcome.profitChange })).toEqual([]);
    expect(e.reasons.length).toBeGreaterThan(1);
  });
  it("the headline is the difference between the two columns of the table", () => {
    expect(outcome.after.profit - outcome.before.profit).toBeCloseTo(outcome.profitChange.likely, 6);
    expect(outcome.profitChange.low).toBeLessThanOrEqual(outcome.profitChange.likely);
    expect(outcome.profitChange.high).toBeGreaterThanOrEqual(outcome.profitChange.likely);
  });
  it("say why new customers come", () => {
    const why = (changes: Change[]) =>
      facts(simulate(cafe, { title: "", changes }, { futures: 20, weeks: 1 }), cafe, changes).find(
        (f) => f.id === "gained",
      )?.text;
    const brownie: Change = { type: "addProduct", name: "Brownie", price: 3.5, unitCost: 1 },
      cut: Change = { type: "price", product: "all", percent: -10 };
    expect(why([brownie])).toMatch(/come for the brownie$/);
    expect(why([cut])).toMatch(/come for the lower prices$/);
    expect(why([brownie, cut])).toMatch(/come for the brownie or the lower prices$/);
    const gained = typicalDay(cafe, [brownie], 6).moments.find((m) => m.kind === "gained");
    if (gained) expect(gained.text).toMatch(/for the brownie/);
  });
  it("accept honest AI wording", async () => {
    const { ctx } = fake({
      reasons: [{ fact: 0, text: `${given.facts[0]}, which brings in more from the same people.` }],
    });
    expect((await explainResult(ctx, cafe, raise, outcome)).source).toBe("model");
  });
  it("reject AI wording with an invented number", async () => {
    const { ctx } = fake({
      reasons: [{ fact: 0, text: "Profit climbs because 9,731 loyal customers stay with you." }],
    });
    const e = await explainResult(ctx, cafe, raise, outcome);
    expect(e.source).toBe("template");
    expect(e.reasons.join()).not.toContain("9,731");
  });
  it("reject AI wording that turns a fact around or swaps its number for another fact's", async () => {
    const fewer = given.facts.findIndex((f) => /fewer customers served/.test(f)),
      number = given.facts[fewer]!.match(/\d+/)![0];
    const other = given.facts.find((f, i) => i !== fewer && /\d/.test(f) && !f.includes(number))!.match(/[\d.,]+/)![0];
    for (const text of [
      `You serve ${number} more customers every week.`,
      `You serve ${other} fewer customers every week.`,
      `You serve twelve hundred fewer customers every week.`,
    ]) {
      const { ctx } = fake({ reasons: [{ fact: fewer, text }] });
      expect((await explainResult(ctx, cafe, raise, outcome)).source, text).toBe("template");
    }
  });
  it("keep the verdict and cautions out of the model's hands", async () => {
    const { ctx } = fake({
      reasons: [{ fact: 0, text: `${given.facts[0]}.` }],
      headline: "You will be rich",
      verdict: "gain",
    });
    expect((await explainResult(ctx, cafe, raise, outcome)).headline).toBe(explain(outcome, cafe, raise).headline);
  });
});

describe("the number check", () => {
  it("finds invented figures and ignores given ones", () => {
    expect(inventedNumbers("Sales rise by $1,250 and 12.5% stay", { a: "$1,250", b: 12.5 })).toEqual([]);
    expect(inventedNumbers("Sales rise by $1,300", { a: "$1,250" })).toEqual([1300]);
  });
});

describe("characters", () => {
  const changes: Change[] = [{ type: "price", product: "all", percent: 25 }];
  const story = typicalDay(cafe, changes, 6);
  const changed = applyChanges(cafe, changes);
  const left = story.after.visits.find((v) => v.reason === "price" && twinOf(story.before, v)?.bought)!;
  const scene: Scene = {
    persona: personaOf(left),
    business: cafe,
    changed,
    today: twinOf(story.before, left) ?? null,
    change: left,
    side: "change",
  };

  it("explain their own simulated choice", () => {
    expect(plainReply(scene, "Why did you leave?")).toMatch(/cost/i);
    expect(visitStory(left, changed)).toMatch(/cost too much/);
  });
  it("say they are simulated when asked", () =>
    expect(plainReply(scene, "are you a real person?")).toMatch(/simulated/));
  it("cannot quote prices that do not exist", async () => {
    const { ctx } = fake({ reply: "I only pay $2.17 for my coffee." });
    expect(await talk(ctx, scene, [], "what would you pay?")).toMatchObject({ source: "rules" });
  });
  it("are never remembered between visitors", async () => {
    const { ctx, calls } = fake({ reply: "It was a bit much for me." });
    await talk(ctx, scene, [], "why?");
    await talk(ctx, scene, [], "why?");
    expect(calls).toHaveLength(2);
  });
});

describe("the Gemini client", () => {
  const ok = { candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: '{"a":1}' }] } }] };
  it("tries the second model when the first is out of quota", async () => {
    const urls: string[] = [];
    const m = gemini("k", ["big", "small"], (async (u: string) => {
      urls.push(u);
      return urls.length === 1 ? new Response("", { status: 429 }) : Response.json(ok);
    }) as never)!;
    expect(await m.ask("s", "u", {})).toEqual({ a: 1 });
    expect(urls.map((u) => u.match(/models\/(\w+)/)?.[1])).toEqual(["big", "small"]);
  });
  it("keeps the key out of the address", async () => {
    let seen = "";
    const m = gemini("top-secret", ["big"], (async (u: string) => {
      seen = u;
      return Response.json(ok);
    }) as never)!;
    await m.ask("s", "u", {});
    expect(seen).not.toContain("top-secret");
  });
});
