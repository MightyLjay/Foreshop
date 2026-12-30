"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { shopX, type View } from "@/scene/views";
import { clock } from "@/state/clock";
import type { Change } from "@/engine";
import { verdictOf } from "@/insight";
import { dayBounds, useShop, type Focus, type Known, type Shop } from "@/state/shop";
import { Ask } from "./Ask";
import { Day } from "./Day";
import { Finder } from "./Finder";
import { useHeight, useMedia } from "./hooks";
import { Person } from "./Person";
import { Receipt } from "./Receipt";
import { StreetView } from "./StreetView";
import { Tags } from "./Tags";
import { When } from "./When";

const WIDTH = 8.4;
const VIEWS = {
  intro: { target: [0, 7.9, -2], span: 37, tall: 25.5, lift: 0.06, turn: -0.17 } satisfies View,
  introPhone: { target: [0, 5.6, -2], span: 21, lift: 0.05, turn: -0.12 } satisfies View,
  wide: { target: [0, 1.95, -2], span: 20.6, lift: 0.045, seconds: 2 } satisfies View,
};
/** Between the changed shop and the rival, which is what a phone has room for. */
const FACING = (shopX(WIDTH, "change") + shopX(WIDTH, "rival")) / 2;
function viewFor(focus: Focus, hasChange: boolean, hasRival: boolean, narrow: boolean): View {
  if (typeof focus === "object")
    return {
      target: focus.point,
      span: narrow ? 4.5 : 6.4,
      lift: 0.1,
      turn: focus.point[0] < 0 ? 0.16 : -0.16,
      seconds: 1.3,
    };
  // A phone cannot show both shops at a useful size, so the pair is shown small and either can be brought closer.
  if (focus === "wide" && hasRival)
    return narrow
      ? { target: [FACING, 2.2, -2], span: 18, lift: 0.05, turn: 0 }
      : { target: [shopX(WIDTH, "change"), 1.95, -2], span: 29.4, lift: 0.045, seconds: 2 };
  if (focus === "wide") return narrow ? { target: [0, 2.2, -2], span: 18, lift: 0.05, turn: 0 } : VIEWS.wide;
  const x = shopX(WIDTH, focus);
  return {
    target: [x + (hasChange ? 0 : 0.2), 1.75, -2.6],
    span: narrow ? 8.8 : hasChange ? 10.2 : 12.5,
    lift: 0.07,
    turn: focus === "today" ? 0.1 : -0.1,
    seconds: 1.6,
  };
}

/** A saved decision shown to somebody else. */
export interface Shared {
  question: string;
  changes: Change[];
  known: Known;
  when: string;
}

/** The first decision a visitor sees. It saves wages and loses more in sales, which is easy to see in the queue. */
const DEMO: { button: string; question: string; changes: Change[] } = {
  button: "Run it with one barista fewer",
  question: "Run with one barista fewer",
  changes: [{ type: "staff", count: 1 }],
};

export function Experience({
  shop: first,
  intro = false,
  report,
  nav,
  actions,
}: {
  shop: Shop;
  intro?: boolean;
  report?: Shared;
  nav?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const shop = useShop((s) => s.shop);
  const focus = useShop((s) => s.focus);
  const changed = useShop((s) => s.changed);
  const story = useShop((s) => s.story);
  const outcome = useShop((s) => s.outcome);
  const explanation = useShop((s) => s.explanation);
  const finding = useShop((s) => s.finding);
  const changes = useShop((s) => s.changes);
  const moment = useShop((s) => s.moment);
  const touring = useShop((s) => s.touring);
  const tab = useShop((s) => s.tab);
  const { open, test, show, look, tour, take, setTab } = useShop.getState();
  const [welcome, setWelcome] = useState(intro || report !== undefined);
  const narrow = useMedia("(max-width: 900px)");
  // Beside the result the two lower panels stack, as in globals.css.
  const stacked = useMedia("(max-width: 1240px)");
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const deck = useRef<HTMLDivElement>(null);
  const deckHeight = useHeight(deck, welcome);

  useEffect(() => {
    void open(first);
  }, [first, open]);

  // After a test, let both shops open, then walk through what went differently, unless the visitor is already looking around.
  useEffect(() => {
    if (!outcome || !story?.moments.length || still) return;
    const id = setTimeout(() => {
      const s = useShop.getState();
      if (s.moment === null && !s.picked && !s.taken) {
        tour(true);
        show(0);
      }
    }, 5200);
    return () => clearTimeout(id);
  }, [outcome, story, still, show, tour]);

  useEffect(() => {
    if (!touring || moment === null) return;
    const id = setTimeout(() => {
      const list = useShop.getState().story?.moments ?? [];
      if (moment + 1 < list.length) show(moment + 1);
      else {
        tour(false);
        show(null);
        look("wide");
        clock.rate = 300;
      }
    }, 8500);
    return () => clearTimeout(id);
  }, [touring, moment, show, look, tour]);

  const looks = useShop((s) => s.looks);
  const rival = Boolean(story?.rival);
  const view = useMemo(
    () => ({
      ...(welcome ? (narrow ? VIEWS.introPhone : VIEWS.intro) : viewFor(focus, changed !== null, rival, narrow)),
      asked: looks,
    }),
    [welcome, focus, changed, rival, narrow, looks],
  );
  const hasResult = Boolean(finding || (outcome && explanation));
  const inset = useMemo(
    () =>
      welcome
        ? { left: 0, right: 0, top: 0, bottom: 0 }
        : narrow
          ? { left: 0, right: 0, top: 50, bottom: Math.round(deckHeight * 0.96) }
          : {
              left: 0,
              right: hasResult ? 388 : 0,
              top: 56,
              bottom: Math.min(stacked && hasResult ? 420 : 200, deckHeight + 10),
            },
    [welcome, narrow, stacked, deckHeight, hasResult],
  );

  const example = () => {
    setWelcome(false);
    clock.rate = 75;
    void test(DEMO.question, DEMO.changes);
  };
  const walkIn = (r: Shared) => {
    setWelcome(false);
    clock.rate = 75;
    void test(r.question, r.changes, undefined, r.known);
  };
  const start = () => {
    setWelcome(false);
    look("wide");
    clock.time = Math.max(clock.time, dayBounds({ shop, changed, story }).from + 1800);
  };
  const receipt = finding ? (
    <Finder />
  ) : shop && outcome && explanation ? (
    <Receipt
      business={shop.business}
      changes={changes}
      outcome={outcome}
      explanation={explanation}
      actions={actions}
      explore={!report}
    />
  ) : null;

  return (
    <main className={`street ${hasResult ? "has-result" : ""}`}>
      <StreetView
        view={view}
        inset={inset}
        still={still}
        onTake={take}
        drive={!welcome}
        shutter={report?.question}
        poster={welcome && intro}
        quiet={welcome}
      />
      {!welcome && <Tags />}
      <header className="top">
        <Link href="/" className="logo">
          Foreshop
        </Link>
        {!welcome && shop && <span className="shop-name">{shop.name}</span>}
        {narrow ? (
          <details className="menu">
            <summary>Menu</summary>
            <nav aria-label="Main">{nav}</nav>
          </details>
        ) : (
          <nav aria-label="Main">{nav}</nav>
        )}
      </header>

      {welcome && report && (
        <section className="intro">
          <div>
            <h1 className="wide-type">{report.question}</h1>
            <p className={`verdict ${verdictOf(report.known.outcome)}`}>{report.known.explanation.headline}</p>
          </div>
          <div className="pitch">
            <p>
              A decision tested at {first.name} on <When at={report.when} />. Walk in to see an ordinary day with and
              without it, with the same customers in both shops.
            </p>
            <div className="row">
              <button className="btn solid" disabled={!shop} onClick={() => walkIn(report)}>
                Walk in
              </button>
            </div>
          </div>
        </section>
      )}
      {welcome && !report && (
        <section className="intro">
          <h1 className="wide-type">See your decision play out before you make it</h1>
          <div className="pitch">
            <p>
              Raise a price, hire someone, stay open later. Foreshop opens a copy of your shop next door, sends the same
              customers to both, and shows you what changes.
            </p>
            <div className="row">
              <button className="btn solid" onClick={example}>
                {DEMO.button}
              </button>
              <Link className="btn line" href="/new">
                Build my own shop
              </Link>
              <button className="btn line" onClick={start}>
                Look around
              </button>
            </div>
          </div>
        </section>
      )}

      {!welcome && (
        <div className={`deck ${report ? "solo" : ""}`} ref={deck}>
          {narrow && hasResult && (
            <div className="tabs">
              <span className="seg" role="group" aria-label="Show">
                <button aria-pressed={tab === "day"} onClick={() => setTab("day")}>
                  The day
                </button>
                <button aria-pressed={tab === "result"} onClick={() => setTab("result")}>
                  {finding ? "The choices" : "The result"}
                </button>
              </span>
            </div>
          )}
          {narrow && hasResult && tab === "result" ? (
            <div className="receipt-wrap">{receipt}</div>
          ) : (
            <>
              {!report && <Ask />}
              <Day />
            </>
          )}
        </div>
      )}
      {!narrow && receipt && <div className="receipt-wrap">{receipt}</div>}
      <Person />
    </main>
  );
}
