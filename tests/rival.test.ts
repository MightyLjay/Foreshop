import { describe, expect, it } from "vitest";
import {
  ANSWERS,
  answersTo,
  applyChanges,
  rivalOf,
  SAMPLES,
  simulate,
  typicalDay,
  type Change,
  type Outcome,
  type WeekNumbers,
} from "@/engine";
import { parseQuestion } from "@/ask/parse";
import { cautions, columnsOf, explain, namesOf, optionsFor, repliesTo, situationOf } from "@/insight";
import { leverChanges, leversAtRest } from "@/insight/levers";

const cafe = SAMPLES.cafe!,
  grocery = SAMPLES.grocery!,
  salon = SAMPLES.salon!;
const run = (changes: Change[], futures = 24, seed?: number, shop = cafe) =>
  simulate(shop, { title: "", changes }, { futures, ...(seed === undefined ? {} : { seed }) });
const rival = (over: Partial<Extract<Change, { type: "rival" }>> = {}): Change => ({
  type: "rival",
  news: "none",
  price: 0,
  walk: 0,
  ...over,
});
const opens = (price = 0, walk = 0) => rival({ news: "opens", price, walk });
const cut: Change = { type: "price", product: "all", percent: -10 };
const balanced = (w: WeekNumbers) =>
  expect(w.revenue - w.goodsCost - w.wasteCost - w.wages - w.fixed).toBeCloseTo(w.profit, 6);

/** Results from the version before rivals existed, 12 futures each. */
const BEFORE: [shop: typeof cafe, changes: Change[], before: number, after: number, likely: number][] = [
  [cafe, [cut], 3041.083333333337, 2884.9229166666664, -156.16041666667056],
  [cafe, [{ type: "staff", count: 1 }], 3041.083333333337, 2235.8875000000053, -805.1958333333324],
  [
    cafe,
    [{ type: "offer", product: "all", percent: -20, from: 15, to: 17 }],
    3041.083333333337,
    2984.3341666666656,
    -56.74916666667169,
  ],
  [
    cafe,
    [{ type: "visitors", percent: -15, because: "rival", guessed: true }],
    3041.083333333337,
    2052.270833333337,
    -988.8125000000003,
  ],
  [grocery, [{ type: "close", days: [0] }], 3206.4958333333348, 2749.058333333335, -457.43749999999983],
  [salon, [{ type: "price", product: "all", percent: 10 }], 607.9583333333334, 821.9208333333326, 213.9624999999993],
];

describe("a test without a rival", () => {
  it.each(BEFORE)("gives exactly the result it always gave (%#)", (shop, changes, before, after, likely) => {
    const o = run(changes, 12, undefined, shop);
    expect(o.rival).toBeUndefined();
    expect(o.before.profit).toBeCloseTo(before, 6);
    expect(o.after.profit).toBeCloseTo(after, 6);
    expect(o.profitChange.likely).toBeCloseTo(likely, 6);
    expect(o.after.lost.rival).toBe(0);
  });
});

describe("a rival shop", () => {
  const opened = run([opens(-10)]),
    answered = run([rival(), cut]);

  it("gives the same result for the same seed, and another for another", () => {
    expect(run([rival(), cut])).toEqual(answered);
    expect(run([rival(), cut], 24, 99).after.profit).not.toBe(answered.after.profit);
  });

  it("has books that add up, in both shops and before and after its answer", () => {
    for (const o of [opened, answered]) {
      const r = o.rival!;
      for (const w of [o.before, o.after, r.first?.after, r.still, r.decided, r.answered]) if (w) balanced(w);
    }
  });

  it("takes customers when it opens: more when it is cheaper, fewer when it is a walk away", () => {
    const same = run([opens()]),
      far = run([opens(0, 5)]);
    expect(same.after.served).toBeLessThan(same.before.served);
    expect(opened.after.served).toBeLessThan(same.after.served);
    expect(far.after.served).toBeGreaterThan(same.after.served);
    expect(same.after.lost.rival).toBeGreaterThan(0);
  });

  it("moves nobody while nothing changes", () => {
    const o = run([rival()]);
    expect(o.after.profit).toBe(o.before.profit);
    expect(o.profitChange).toEqual({ low: 0, likely: 0, high: 0 });
  });

  it("only takes customers over when it is the one that got cheaper", () => {
    const cheaper = run([rival({ news: "prices", price: -10 })]),
      dearer = run([rival({ news: "prices", price: 10 })]);
    expect(cheaper.after.profit).toBeLessThan(cheaper.before.profit);
    expect(dearer.after.profit).toBeGreaterThan(dearer.before.profit);
  });
});

describe("the rival's answer", () => {
  const o = run([rival(), cut], 40),
    r = o.rival!;

  it("is the one that pays best for the rival", () => {
    expect(r.choices[0]).toMatchObject({ kind: "nothing", gain: 0 });
    expect(r.answer).not.toBe("nothing");
    expect(r.choices.find((c) => c.kind === r.answer)!.gain).toBe(Math.max(...r.choices.map((c) => c.gain)));
    expect(r.sure).toBeGreaterThan(0);
    expect(r.sure).toBeLessThanOrEqual(1);
  });

  it("eats into what the decision was worth before it", () => {
    expect(r.first!.profitChange.likely).toBeGreaterThan(0);
    expect(o.profitChange.likely).toBeLessThan(r.first!.profitChange.likely);
    expect(r.answered.profit).toBeGreaterThan(r.decided.profit);
  });

  it("is a price answer only when prices moved", () => {
    const today = applyChanges(cafe, []),
      kinds = (changes: Change[]) => answersTo(today, applyChanges(cafe, changes), today).map((a) => a.kind);
    expect(kinds([cut])).toEqual(expect.arrayContaining(["match", "undercut"]));
    for (const change of [
      { type: "staff", count: 3 },
      { type: "wage", perHour: 20 },
    ] as Change[]) {
      expect(kinds([change])).not.toContain("match");
      expect(kinds([change])).not.toContain("undercut");
    }
    for (const k of kinds([cut])) expect(ANSWERS).toContain(k);
  });

  it("does not come when the decision hardly touches it", () => {
    const quiet = run([rival(), { type: "wage", perHour: cafe.staff.wagePerHour + 1 }]).rival!;
    expect(quiet.noticed).toBe(false);
    expect(quiet.answer).toBe("nothing");
    expect(quiet.first).toBeUndefined();
  });

  it("does not come when there was no decision to answer", () => {
    const only = run([opens(-10)]).rival!;
    expect(only.decision).toBe(false);
    expect(only.answer).toBe("nothing");
  });
});

describe("the day in the street with a rival", () => {
  const story = typicalDay(cafe, [rival(), cut], 5, undefined, "undercut"),
    street = story.rival!;

  it("lets everybody buy in one shop at most", () => {
    const boughtHere = new Set(story.after.visits.filter((v) => v.bought).map((v) => v.customer.id));
    const came = street.day.visits.filter((v) => v.from === "you");
    expect(came.length).toBeGreaterThan(0);
    for (const v of came) expect(boughtHere.has(v.customer.id)).toBe(false);
    for (const v of came) expect(v.because).toBeDefined();
  });

  it("shows the answer as a key moment, and the new prices only from then on", () => {
    const { answer } = street;
    expect(answer?.kind).toBe("undercut");
    expect(story.moments.some((m) => m.kind === "answer" && m.side === "rival")).toBe(true);
    const price = (b: typeof cafe) => b.products[0]!.price;
    expect(price(answer!.shop)).toBeLessThan(price(applyChanges(cafe, [cut])));
    expect(price(street.shop)).toBe(price(cafe));
  });

  it("plays the same day again for the same question", () => {
    expect(typicalDay(cafe, [rival(), cut], 5, undefined, "undercut")).toEqual(story);
  });
});

describe("telling the owner about a rival", () => {
  const names = (o: Outcome) => columnsOf(o).map((c) => c.name);

  it("puts the numbers before and after the answer side by side", () => {
    const o = run([rival(), cut], 40);
    expect(names(o)).toEqual(["Today", "With change", "After its answer"]);
    expect(explain(o, cafe, o.scenario.changes).headline).toMatch(/^Pays only until the rival/);
    expect(names(run([opens()]))).toEqual(["Today", "With the rival"]);
    expect(names(run([rival({ news: "prices", price: -10 })]))).toEqual(["Before", "After"]);
    expect(names(run([cut]))).toEqual(["Today", "With change"]);
  });

  it("calls the two shops what they stand for", () => {
    expect(namesOf([opens()]).change.full).toBe("With the rival");
    expect(namesOf([opens(), cut]).today.full).toBe("If you do nothing");
    expect(namesOf([cut]).today.full).toBe("Today");
  });

  it("says next to the result that the split and the answer are assumptions", () => {
    expect(cautions(cafe, [opens()]).join(" ")).toMatch(/are assumptions/);
    expect(cautions(cafe, [cut]).join(" ")).not.toMatch(/rival/i);
  });

  it("still explains reports that were saved before rivals existed", () => {
    const old = structuredClone(run([cut]));
    for (const w of [old.before, old.after]) delete (w.lost as Partial<typeof w.lost>).rival;
    const { headline, reasons } = explain(old, cafe, [cut]);
    expect([headline, ...reasons].join(" ")).not.toMatch(/NaN|undefined|rival/);
  });

  it("keeps the rival in every reply and every choice it compares", () => {
    const changes = [opens(-10)];
    const replies = repliesTo(cafe, changes);
    expect(replies.length).toBeGreaterThan(2);
    for (const x of replies) expect(rivalOf(x.changes)).toEqual(changes[0]);
    const options = optionsFor(cafe, { find: "price", product: "all", given: situationOf(changes) } as Parameters<
      typeof optionsFor
    >[1]);
    for (const x of options) if (x.changes.length) expect(rivalOf(x.changes)).toEqual(changes[0]);
  });

  it("can be set with the sliders", () => {
    const rest = leversAtRest(cafe);
    expect(leverChanges(cafe, { ...rest, rival: "opens", rivalPrice: -10 })).toEqual([opens(-10)]);
    // One that is already there has nothing to answer until something changes.
    expect(leverChanges(cafe, { ...rest, rival: "there" })).toEqual([]);
    expect(leverChanges(cafe, { ...rest, rival: "there", percent: -10 })).toEqual([rival(), cut]);
  });
});

describe("questions about a rival", () => {
  const read = (q: string) => {
    const r = parseQuestion(q, cafe);
    return r.ok ? r.changes : r.message;
  };
  it("reads the question this was built for", () => {
    expect(read("What if a café opens next door and undercuts me by 10%?")).toEqual([opens(-10)]);
    expect(read("There is a café next door with the same prices. What if I cut all my prices by 10%?")).toEqual([
      rival(),
      cut,
    ]);
  });
  it("never takes the rival's prices for the owner's", () => {
    expect(read("the rival next door cut its prices by 10%")).toEqual([rival({ news: "prices", price: -10 })]);
  });
});
