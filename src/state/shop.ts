import { create } from "zustand";
import { applyChanges, type Belief, type Business, type Change, type DayStory, type Outcome, type Side, type Visit, type Weekday } from "@/engine";
import { explain, type Explanation } from "@/insight";
import type { ShopStyle } from "@/scene/plan";
import { explainBetter } from "@/ask/client";
import { clock } from "./clock";
import { playDay, runTest } from "./sim";

export interface Shop { id: string | null; name: string; business: Business; style: ShopStyle; role: "guest" | "owner" | "viewer"; belief?: Belief | null }
/** A result that was saved earlier, so a report always shows exactly what was shared. */
export interface Known { outcome: Outcome; explanation: Explanation }
export type Focus = "wide" | Side | { point: [number, number, number] };
export type Picked =
  | { kind: "customer"; side: Side; visit: Visit; twin: Visit | undefined }
  | { kind: "staff"; side: Side; index: number };

interface State {
  shop: Shop | null;
  question: string;
  changes: Change[];
  changed: Business | null;
  story: DayStory | null;
  outcome: Outcome | null;
  explanation: Explanation | null;
  weekday: Weekday | undefined;
  busy: boolean;
  error: string | null;
  focus: Focus;
  /** Index of the key moment being shown, or null when the day plays straight through. */
  moment: number | null;
  picked: Picked | null;
  /** True while the key moments play one after another. */
  touring: boolean;
  /** Which half a phone shows below the street. */
  tab: "day" | "result";
  tour: (on: boolean) => void;
  setTab: (t: "day" | "result") => void;
  open: (shop: Shop) => Promise<void>;
  test: (question: string, changes: Change[], weekday?: Weekday, known?: Known) => Promise<void>;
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
  const hours = [s.shop?.business.open[d], s.changed?.open[d]].filter((h) => h != null);
  if (!hours.length) return { from: 8 * 3600, to: 18 * 3600 };
  return { from: (Math.min(...hours.map((h) => h.from)) - 0.25) * 3600, to: (Math.max(...hours.map((h) => h.to)) + 0.35) * 3600 };
}

let ticket = 0;

export const useShop = create<State>((set, get) => ({
  shop: null, question: "", changes: [], changed: null, story: null, outcome: null, explanation: null,
  weekday: undefined, busy: false, error: null, focus: "today", moment: null, picked: null, touring: false, tab: "day",

  open: async (shop) => {
    const mine = ++ticket;
    set({ shop, question: "", changes: [], changed: null, outcome: null, explanation: null, story: null, picked: null, moment: null, touring: false, tab: "day", focus: "today", error: null, weekday: undefined, busy: false });
    const story = await playDay(shop.business, []);
    if (mine !== ticket) return;
    set({ story });
    const { from, to } = dayBounds(get());
    // Arrive when there is something to see, not at the moment the lights go on.
    clock.time = from + (to - from) * 0.28;
    clock.playing = true;
  },

  preview: (shop, story) => {
    const first = get().shop === null;
    ticket++;
    set({ shop, story, question: "", changes: [], changed: null, outcome: null, explanation: null, picked: null, moment: null, error: null, weekday: undefined, focus: "today", busy: false });
    const { from, to } = dayBounds(get());
    if (first || clock.time < from || clock.time > to - 1800) clock.time = from + (to - from) * 0.3;
    clock.playing = true;
  },

  test: async (question, changes, weekday, known) => {
    const { shop } = get();
    if (!shop) return;
    const mine = ++ticket;
    set({ busy: true, error: null, picked: null, touring: false, tab: "day" });
    try {
      const changed = applyChanges(shop.business, changes);
      const story = await playDay(shop.business, changes, weekday);
      if (mine !== ticket) return;
      // The shops start acting out the day at once. The full set of futures takes about a second more.
      set({ question, changes, changed, story, weekday, outcome: null, explanation: null, focus: "wide", moment: null });
      clock.time = dayBounds(get()).from + 900;
      clock.playing = true;
      const outcome = known?.outcome ?? await runTest(shop.business, changes, shop.belief);
      if (mine !== ticket) return;
      set({ outcome, explanation: known?.explanation ?? explain(outcome, shop.business, changes), busy: false, tab: "result" });
      if (known) return;
      const better = await explainBetter(shop.business, changes, outcome);
      if (mine === ticket && better) set({ explanation: better });
    } catch (e) {
      if (mine === ticket) set({ busy: false, error: e instanceof Error ? e.message : "The test could not run. Try it again." });
    }
  },

  clear: async () => { const { shop, open } = get(); if (shop) await open(shop); },

  setWeekday: async (weekday) => {
    const { shop, changes } = get();
    if (!shop) return;
    const mine = ++ticket;
    const story = await playDay(shop.business, changes, weekday);
    if (mine !== ticket) return;
    set({ story, weekday, moment: null, picked: null, busy: false });
    clock.time = dayBounds(get()).from + 900;
    clock.playing = true;
  },

  show: (moment) => {
    const m = moment === null ? undefined : get().story?.moments[moment];
    if (moment === null || !m) { set({ moment: null }); return; }
    clock.time = m.time - 45;
    clock.rate = 15;
    clock.playing = true;
    set({ moment, focus: m.side, picked: null });
  },

  look: (focus) => set({ focus }),
  pick: (picked) => set(picked ? { picked, touring: false } : { picked }),
  tour: (touring) => set({ touring }),
  setTab: (tab) => set({ tab }),
}));
