import { create } from "zustand";
import {
  applyChanges,
  type Belief,
  type Business,
  type Change,
  type DayStory,
  type Outcome,
  type Place,
  type Visit,
  type Weekday,
} from "@/engine";
import { explain, optionsFor, type Explanation, type Goal, type Option } from "@/insight";
import { meetingKey, nextToMeet } from "@/insight/meet";
import type { ShopStyle } from "@/insight/style";
import { explainBetter } from "@/ask/client";
import { clock, hold, play, release } from "./clock";
import { playDay, runTest, tryOption } from "./sim";

export interface Shop {
  id: string | null;
  name: string;
  business: Business;
  style: ShopStyle;
  role: "guest" | "owner" | "viewer";
  belief?: Belief | null;
}
/** A result that was saved earlier, so a report always shows exactly what was shared. */
export interface Known {
  outcome: Outcome;
  explanation: Explanation;
}
/** Many choices being tried for one goal, such as the best price. */
export interface Finding {
  goal: Goal;
  options: Option[];
  failed?: boolean;
}
export type Focus = "wide" | Place | { point: [number, number, number] };
export type Picked =
  /** `follow` asks the camera to go to them, because nobody clicked on them in the street. */
  | { kind: "customer"; side: Place; visit: Visit; twin: Visit | undefined; follow?: boolean }
  | { kind: "staff"; side: Place; index: number };

interface State {
  shop: Shop | null;
  question: string;
  changes: Change[];
  changed: Business | null;
  story: DayStory | null;
  outcome: Outcome | null;
  explanation: Explanation | null;
  finding: Finding | null;
  weekday: Weekday | undefined;
  busy: boolean;
  error: string | null;
  focus: Focus;
  /** Index of the key moment being shown, or null when the day plays straight through. */
  moment: number | null;
  picked: Picked | null;
  /** True while the key moments play one after another. */
  touring: boolean;
  /** The visitor has taken charge of the view or the day, so no tour starts by itself until the next test. */
  taken: boolean;
  /** Counts requests to look somewhere, so asking for the same place again goes back to it. */
  looks: number;
  /** Which half a phone shows below the street. */
  tab: "day" | "result";
  tour: (on: boolean) => void;
  take: () => void;
  /** Introduces a customer without needing to click on them in the street. */
  meet: () => void;
  setTab: (t: "day" | "result") => void;
  open: (shop: Shop) => Promise<void>;
  test: (question: string, changes: Change[], weekday?: Weekday, known?: Known) => Promise<void>;
  /** Tries every choice for a goal, one after another, and shows them side by side. */
  find: (goal: Goal) => Promise<void>;
  stopFinding: () => void;
  /** Swaps the shop on screen while it is being built, without restarting the day. */
  preview: (shop: Shop, story: DayStory) => void;
  clear: () => Promise<void>;
  setWeekday: (d: Weekday) => Promise<void>;
  show: (moment: number | null) => void;
  look: (focus: Focus) => void;
  pick: (p: Picked | null) => void;
}

export function dayBounds(s: Pick<State, "shop" | "changed" | "story">): { from: number; to: number } {
  const d = s.story?.weekday ?? 1;
  const { rival } = s.story ?? {};
  const hours = [s.shop?.business.open[d], s.changed?.open[d], rival?.shop.open[d], rival?.answer?.shop.open[d]].filter(
    (h) => h != null,
  );
  if (!hours.length) return { from: 8 * 3600, to: 18 * 3600 };
  return {
    from: (Math.min(...hours.map((h) => h.from)) - 0.25) * 3600,
    to: (Math.max(...hours.map((h) => h.to)) + 0.35) * 3600,
  };
}

let ticket = 0;
/** Choosing a weekday must not cancel a test that is still running, so it counts separately. */
let dayTicket = 0;
let search = 0;
/** Starts the clock somewhere in the day that is now on screen. */
const startAt = (s: Pick<State, "shop" | "changed" | "story">, at: (from: number, to: number) => number) => {
  const { from, to } = dayBounds(s);
  clock.end = to;
  clock.time = at(from, to);
  play(true);
};
/** Moves the day to the moment somebody has just come in. Walking in takes real time, so it depends on the speed. */
export function goTo(visit: Visit) {
  clock.time = visit.arrive + clock.rate * 0.7;
  clock.cuts++;
}
let met = new Set<string>();
let metIn: DayStory | null = null;

export const useShop = create<State>((set, get) => ({
  shop: null,
  question: "",
  changes: [],
  changed: null,
  story: null,
  outcome: null,
  explanation: null,
  finding: null,
  weekday: undefined,
  busy: false,
  error: null,
  focus: "today",
  moment: null,
  picked: null,
  touring: false,
  taken: false,
  looks: 0,
  tab: "day",

  open: async (shop) => {
    const mine = ++ticket;
    set({
      shop,
      question: "",
      changes: [],
      changed: null,
      outcome: null,
      explanation: null,
      finding: null,
      story: null,
      picked: null,
      moment: null,
      touring: false,
      taken: false,
      tab: "day",
      focus: "today",
      error: null,
      weekday: undefined,
      busy: false,
    });
    const story = await playDay(shop.business, []);
    if (mine !== ticket) return;
    set({ story });
    // Arrive when there is something to see, not at the moment the lights go on.
    startAt(get(), (from, to) => from + (to - from) * 0.28);
  },

  preview: (shop, story) => {
    const first = get().shop === null;
    ticket++;
    set({
      shop,
      story,
      question: "",
      changes: [],
      changed: null,
      outcome: null,
      explanation: null,
      finding: null,
      picked: null,
      moment: null,
      error: null,
      weekday: undefined,
      focus: "today",
      busy: false,
    });
    startAt(get(), (from, to) =>
      first || clock.time < from || clock.time > to - 1800 ? from + (to - from) * 0.3 : clock.time,
    );
  },

  test: async (question, changes, weekday, known) => {
    const { shop } = get();
    if (!shop) return;
    const mine = ++ticket;
    set({ busy: true, error: null, finding: null, picked: null, touring: false, taken: false, tab: "day" });
    try {
      const changed = applyChanges(shop.business, changes);
      // A saved result already knows what the rival does. A new one finds out below, while the day plays.
      const story = await playDay(shop.business, changes, weekday, known?.outcome.rival?.answer);
      if (mine !== ticket) return;
      // The shops start acting out the day at once. The full set of futures takes about a second more.
      set({
        question,
        changes,
        changed,
        story,
        weekday,
        outcome: null,
        explanation: null,
        focus: "wide",
        moment: null,
      });
      startAt(get(), (from) => from + 900);
      const outcome = known?.outcome ?? (await runTest(shop.business, changes, shop.belief));
      if (mine !== ticket) return;
      set({
        outcome,
        explanation: known?.explanation ?? explain(outcome, shop.business, changes),
        busy: false,
        tab: "result",
      });
      if (known) return;
      const answer = outcome.rival?.answer;
      if (answer && answer !== "nothing") {
        // The same people on the same day, now with the rival's answer halfway through it.
        const now = get().story,
          day = now && (await playDay(shop.business, changes, now.weekday, answer));
        if (mine === ticket && day && get().story === now) set({ story: day });
      }
      const better = await explainBetter(shop.business, changes, outcome);
      if (mine === ticket && better) set({ explanation: better });
    } catch (e) {
      if (mine === ticket)
        set({ busy: false, error: e instanceof Error ? e.message : "The test could not run. Try it again." });
    }
  },

  find: async (goal) => {
    const { shop } = get();
    if (!shop) return;
    const mine = ++search,
      options = optionsFor(shop.business, goal);
    // The day may be standing still for a conversation, which this ends.
    release();
    set({ finding: { goal, options }, tab: "result", picked: null, touring: false, error: null });
    try {
      for (const [i, o] of options.entries()) {
        // Today against today is always zero, so it needs no simulation.
        const result = o.changes.length
          ? await tryOption(shop.business, o.changes, shop.belief)
          : { low: 0, likely: 0, high: 0, chance: 0 };
        const now = get().finding;
        if (mine !== search || !now || get().shop !== shop) return;
        set({ finding: { goal, options: now.options.map((x, k) => (k === i ? { ...x, result } : x)) } });
      }
    } catch {
      const now = get().finding;
      if (mine === search && now) set({ finding: { ...now, failed: true } });
    }
  },
  stopFinding: () => {
    search++;
    set({ finding: null, tab: get().outcome ? "result" : "day" });
  },

  clear: async () => {
    const { shop, open } = get();
    if (shop) await open(shop);
  },

  setWeekday: async (weekday) => {
    const { shop, changes } = get();
    if (!shop) return;
    const mine = ++dayTicket;
    const story = await playDay(shop.business, changes, weekday, get().outcome?.rival?.answer);
    // Another day, another test or another shop may have been chosen while this day was worked out.
    if (mine !== dayTicket || get().changes !== changes || get().shop !== shop) return;
    set({ story, weekday, moment: null, picked: null });
    startAt(get(), (from) => from + 900);
  },

  show: (moment) => {
    const m = moment === null ? undefined : get().story?.moments[moment];
    if (moment === null || !m) {
      set({ moment: null });
      return;
    }
    clock.time = m.time - 45;
    clock.rate = 15;
    play(true);
    set({ moment, focus: m.side, looks: get().looks + 1, picked: null });
  },

  look: (focus) => set({ focus, looks: get().looks + 1 }),
  pick: (picked) => {
    if (picked?.kind === "customer") hold();
    else release();
    set(picked ? { picked, touring: false } : { picked });
  },
  tour: (touring) => set({ touring }),
  take: () => {
    if (!get().taken || get().touring) set({ touring: false, taken: true });
  },
  meet: () => {
    const { story, changed, focus, picked } = get();
    if (!story) return;
    if (metIn !== story) {
      met = new Set();
      metIn = story;
    }
    const sides: Place[] = !changed
      ? ["today"]
      : focus === "today" || focus === "change" || focus === "rival"
        ? [focus]
        : typeof focus === "object" && picked
          ? [picked.side]
          : ["change", ...(story.rival ? (["rival"] as const) : []), "today"];
    const m = nextToMeet(story, sides, clock.time, met);
    if (!m) return;
    met.add(meetingKey(m));
    if (clock.time < m.visit.arrive + 5 || clock.time >= m.visit.leave) goTo(m.visit);
    hold();
    set({
      picked: { kind: "customer", side: m.side, visit: m.visit, twin: changed ? m.twin : undefined, follow: true },
      focus: m.side,
      looks: get().looks + 1,
      moment: null,
      touring: false,
      taken: false,
    });
  },
  setTab: (tab) => set({ tab }),
}));
