"use client";
import Link from "next/link";
import type { Business, Change, Outcome } from "@/engine";
import {
  about,
  breakEven,
  breakEvenOf,
  columnsOf,
  COULD,
  describeAll,
  isBet,
  isDecision,
  money,
  onlyCosts,
  repliesTo,
  RIVAL_NEXT_DOOR,
  situationOf,
  tiny,
  verdictOf,
  type Explanation,
} from "@/insight";
import { useShop } from "@/state/shop";

/** A round number of futures is a property of the test, not of the world, so the ends are put in words. */
function odds(o: Outcome): string {
  const p = o.chanceBetter;
  if (p >= 0.985) return "Better in nearly every simulated future.";
  if (p <= 0.015) return "Worse in nearly every simulated future.";
  return `Better in ${Math.round(p * o.futures)} of ${o.futures} simulated futures.`;
}

export function Receipt({
  business,
  changes,
  outcome,
  explanation,
  actions,
  explore = true,
}: {
  business: Business;
  changes: Change[];
  outcome: Outcome;
  explanation: Explanation;
  actions?: React.ReactNode;
  explore?: boolean;
}) {
  const { find, test } = useShop.getState();
  const c = business.currency;
  const { profitChange: p } = outcome;
  const columns = columnsOf(outcome),
    first = outcome.rival?.first;
  const has = (type: Change["type"]) => changes.some((x) => x.type === type);
  const bills =
    has("delivery") && has("spend")
      ? "Rent, bills, fees and extras"
      : has("delivery")
        ? "Rent, bills and fees"
        : has("spend")
          ? "Rent, bills and extras"
          : "Rent and bills";
  type Week = Outcome["before"];
  const rows: [string, (w: Week) => string][] = [
    ["Customers served", (w) => Math.round(w.served).toLocaleString("en-US")],
    ["Sales", (w) => money(w.revenue, c)],
    ["Goods", (w) => money(-w.goodsCost, c)],
    ["Unsold stock", (w) => money(-w.wasteCost, c)],
    ["Wages", (w) => money(-w.wages, c)],
    [bills, (w) => money(-w.fixed, c)],
  ];
  const situation = situationOf(changes),
    replies = repliesTo(business, changes);
  const flat = p.low === 0 && p.high === 0,
    small = !flat && tiny(outcome);
  return (
    <article className="receipt" aria-label="Result">
      <h2 className={`wide-type ${flat ? "" : verdictOf(outcome)}`}>{explanation.headline}</h2>
      {small && (
        <p className="sub">
          In most simulated futures it moves profit by less than{" "}
          <b>{money(Math.max(1, Math.ceil(Math.max(Math.abs(p.low), Math.abs(p.high)))), c)}</b> a week.
        </p>
      )}
      {!flat && !small && (
        <p className="sub">
          {about(p.low) === about(p.high) ? (
            "This comes out the same in every simulated future, because it does not depend on how many customers come."
          ) : (
            <>
              {first && (
                <>
                  About <b>{money(about(first.profitChange.likely), c, true)}</b> a week until it answers, then{" "}
                  <b>{money(about(p.likely), c, true)}</b>.{" "}
                </>
              )}
              Most likely between <b>{money(about(p.low), c, true)}</b> and <b>{money(about(p.high), c, true)}</b> a
              week. {odds(outcome)}
            </>
          )}
        </p>
      )}
      <table className={`num ${columns.length > 2 ? "three" : ""}`}>
        <caption className="sr">An average week, side by side</caption>
        <thead>
          <tr>
            <th scope="col">Average week</th>
            {columns.map((x) => (
              <th scope="col" key={x.name}>
                {x.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, show]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {columns.map((x) => (
                <td key={x.name}>{show(x.week)}</td>
              ))}
            </tr>
          ))}
          <tr className="total">
            <th scope="row">Profit</th>
            {columns.map((x) => (
              <td key={x.name}>{money(x.week.profit, c)}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <Answers outcome={outcome} currency={c} />
      <Stakes outcome={outcome} changes={changes} currency={c} />
      {!flat && !small && (
        <section>
          <h3>How sure is this?</h3>
          <Spread outcome={outcome} currency={c} />
          <p className="source">
            <Link href="/proof">See how its predictions compare with real shops</Link>
          </p>
        </section>
      )}
      {explanation.reasons.length > 0 && (
        <section>
          <h3>Why</h3>
          <ul className="reasons">
            {explanation.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="source">
            {explanation.source === "model"
              ? "Worded by AI. Every number comes from the simulation and was checked."
              : "Written from the simulation's own numbers."}
          </p>
        </section>
      )}
      {explanation.cautions.length > 0 && (
        <section className="caution" aria-label="What to be careful about">
          {explanation.cautions.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </section>
      )}
      {explore && replies.length > 0 && (
        <section>
          <h3>What could you do about it?</h3>
          <p>Test a reply, and see what the rival does next.</p>
          <div className="actions">
            {replies.map((r) => (
              <button
                key={r.label}
                className="btn plain small"
                onClick={() => void test(describeAll(business, r.changes), r.changes)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </section>
      )}
      {explore && !outcome.rival && isDecision(changes) && !isBet(changes) && (
        <section>
          <h3>What if a rival answers?</h3>
          <p>Put a shop like yours next door, and let it react to this change.</p>
          <div className="actions">
            <button
              className="btn plain small"
              onClick={() => {
                const list = [RIVAL_NEXT_DOOR, ...changes];
                void test(describeAll(business, list), list);
              }}
            >
              Add a rival
            </button>
          </div>
        </section>
      )}
      {explore && (
        <section>
          <h3>Look for a better choice</h3>
          <div className="actions">
            <button
              className="btn plain small"
              onClick={() => void find({ find: "price", product: "all", given: situation })}
            >
              Compare prices
            </button>
            <button className="btn plain small" onClick={() => void find({ find: "staff", given: situation })}>
              Compare staff levels
            </button>
            <button className="btn plain small" onClick={() => void find({ find: "hours", given: situation })}>
              Compare hours
            </button>
          </div>
        </section>
      )}
      {actions && <section className="actions">{actions}</section>}
    </article>
  );
}

/** Everything the rival could do about the change, what it would earn, and what is then left for the owner. */
function Answers({ outcome, currency }: { outcome: Outcome; currency: string }) {
  const r = outcome.rival;
  if (!r?.decision || r.choices.length < 2) return null;
  const often = Math.round(r.sure * 100);
  return (
    <section>
      <h3>What the rival could do</h3>
      <table className="num answers">
        <thead>
          <tr>
            <th scope="col">Its choice</th>
            <th scope="col">Earns it</th>
            <th scope="col">Leaves you</th>
          </tr>
        </thead>
        <tbody>
          {r.choices.map((x) => (
            <tr key={x.kind} className={x.kind === r.answer ? "pick" : undefined}>
              <th scope="row">
                {COULD[x.kind]}
                {x.kind === r.answer && <span className="sr"> (what it chooses)</span>}
              </th>
              <td>{x.kind === "nothing" ? "0" : money(about(x.gain), currency, true)}</td>
              <td>{money(about(x.yours), currency, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="source">
        Profit a week. The rival takes the marked choice, because it pays best. It was the best or nearly the best in{" "}
        {often}% of the futures it tried.
      </p>
    </section>
  );
}

/** Every simulated future as a small bar chart: losses left of the line, gains right of it. */
function Spread({ outcome, currency }: { outcome: Outcome; currency: string }) {
  const { spread } = outcome;
  const lo = Math.min(0, spread[Math.floor(spread.length * 0.02)] ?? 0),
    hi = Math.max(0, spread[Math.ceil(spread.length * 0.98) - 1] ?? 0);
  const W = 328,
    H = 70,
    bins = 29;
  const bar = (hi - lo) / bins || 1;
  // Bins line up with zero, so no bar mixes losses and gains.
  const first = Math.floor(lo / bar),
    last = Math.ceil(hi / bar);
  const counts = Array.from({ length: Math.max(1, last - first) }, () => 0);
  for (const v of spread) {
    const i = Math.min(counts.length - 1, Math.max(0, Math.floor(v / bar) - first));
    counts[i] = (counts[i] ?? 0) + 1;
  }
  const top = Math.max(...counts),
    w = W / counts.length,
    zero = -first * w;
  const worse = spread.filter((v) => v < 0).length;
  return (
    <svg
      className="spread num"
      viewBox={`0 0 ${W} ${H + 20}`}
      role="img"
      aria-label={`${worse} of ${spread.length} simulated futures make less profit, ${spread.length - worse} make the same or more`}
    >
      {counts.map(
        (n, i) =>
          n > 0 && (
            <rect
              key={i}
              x={i * w + 0.75}
              width={Math.max(1, w - 1.5)}
              y={H - (n / top) * (H - 4)}
              height={(n / top) * (H - 4)}
              fill={i + first < 0 ? "var(--loss)" : "var(--gain)"}
            />
          ),
      )}
      <line x1={zero} x2={zero} y1={0} y2={H + 3} stroke="var(--ink)" strokeWidth="1.5" />
      <text x={zero > W - 66 ? zero - 5 : zero + 5} textAnchor={zero > W - 66 ? "end" : "start"} y={10}>
        No change
      </text>
      <text x={0} y={H + 16}>
        {money(about(lo), currency, true)}
      </text>
      <text x={W} y={H + 16} textAnchor="end">
        {money(about(hi), currency, true)} a week
      </text>
    </svg>
  );
}

/** Where the break-even point lies, next to the number of customers the test expects. */
function Stakes({ outcome, changes, currency }: { outcome: Outcome; changes: Change[]; currency: string }) {
  const e = breakEven(outcome),
    text = breakEvenOf(outcome, changes, currency);
  if (!text) return null;
  if (!e)
    return (
      <section>
        <h3>What has to be true</h3>
        <p>{text}</p>
      </section>
    );
  const pts = [0, e.needed, e.low, e.high],
    pad = Math.max(3, (Math.max(...pts) - Math.min(...pts)) * 0.14);
  const lo = Math.min(...pts) - pad,
    hi = Math.max(...pts) + pad,
    W = 328;
  const x = (v: number) => ((v - lo) / (hi - lo)) * W,
    label = (n: number) =>
      `${Math.round(n) > 0 ? "+" : Math.round(n) < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
  const show = !isBet(changes) && !onlyCosts(changes);
  const end = (v: number): "start" | "middle" | "end" => (x(v) < 44 ? "start" : x(v) > W - 44 ? "end" : "middle");
  return (
    <section>
      <h3>What has to be true</h3>
      <p>{text}</p>
      {show && (
        <figure style={{ marginTop: 10 }}>
          <svg
            className="spread num"
            viewBox={`0 0 ${W} 62`}
            role="img"
            aria-label={`Customers a week compared with today. Break-even at ${label(e.needed)}. The test expects ${label(e.expected)}, between ${label(e.low)} and ${label(e.high)}.`}
          >
            <rect x={0} y={26} width={x(e.needed)} height={12} fill="var(--loss)" opacity={0.2} />
            <rect x={x(e.needed)} y={26} width={W - x(e.needed)} height={12} fill="var(--gain)" opacity={0.24} />
            <rect
              x={x(e.low)}
              y={29.5}
              width={Math.max(2, x(e.high) - x(e.low))}
              height={5}
              rx={2.5}
              fill="var(--change)"
            />
            <circle cx={x(e.expected)} cy={32} r={5.5} fill="var(--change)" stroke="var(--paper)" strokeWidth={2} />
            <line x1={x(e.needed)} x2={x(e.needed)} y1={17} y2={42} stroke="var(--ink)" strokeWidth={1.5} />
            <text x={x(e.needed)} y={12} textAnchor={end(e.needed)} style={{ fill: "var(--ink)", fontWeight: 650 }}>
              Break-even {label(e.needed)}
            </text>
            <text x={x(e.expected)} y={57} textAnchor={end(e.expected)}>
              Expected {label(e.expected)}
            </text>
          </svg>
          <figcaption className="source">
            Customers a week, compared with today. The blue bar covers the middle 80% of simulated futures.
          </figcaption>
        </figure>
      )}
    </section>
  );
}
