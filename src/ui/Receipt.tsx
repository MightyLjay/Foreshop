"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Business, Outcome, SweepPoint } from "@/engine";
import { about, money, verdictOf, type Explanation } from "@/insight";
import { runSweep } from "@/state/sim";

export function Receipt({ business, outcome, explanation, actions, explore = true }: { business: Business; outcome: Outcome; explanation: Explanation; actions?: React.ReactNode; explore?: boolean }) {
  const c = business.currency;
  const { before: a, after: b, profitChange: p } = outcome;
  const rows: [string, string, string][] = [
    ["Customers served", Math.round(a.served).toLocaleString("en-US"), Math.round(b.served).toLocaleString("en-US")],
    ["Sales", money(a.revenue, c), money(b.revenue, c)],
    ["Goods", money(-a.goodsCost, c), money(-b.goodsCost, c)],
    ["Unsold stock", money(-a.wasteCost, c), money(-b.wasteCost, c)],
    ["Wages", money(-a.wages, c), money(-b.wages, c)],
    ["Rent and bills", money(-a.fixed, c), money(-b.fixed, c)],
  ];
  const flat = p.low === 0 && p.high === 0;
  return (
    <article className="receipt" aria-label="Result">
      <h2 className={`wide-type ${flat ? "" : verdictOf(outcome)}`}>{explanation.headline}</h2>
      {!flat && <p className="sub">Most likely between <b>{money(about(p.low), c, true)}</b> and <b>{money(about(p.high), c, true)}</b> a week. Better in {Math.round(outcome.chanceBetter * outcome.futures)} of {outcome.futures} simulated futures.</p>}
      <table className="num">
        <caption className="sr">An average week in both shops</caption>
        <thead><tr><th scope="col">Average week</th><th scope="col">Today</th><th scope="col">With change</th></tr></thead>
        <tbody>
          {rows.map(([name, x, y]) => <tr key={name}><th scope="row">{name}</th><td>{x}</td><td>{y}</td></tr>)}
          <tr className="total"><th scope="row">Profit</th><td>{money(a.profit, c)}</td><td>{money(b.profit, c)}</td></tr>
        </tbody>
      </table>
      {!flat && <section><h3>How sure is this?</h3><Spread outcome={outcome} currency={c} /><p className="source"><Link href="/proof">See how its predictions compare with real shops</Link></p></section>}
      {explanation.reasons.length > 0 && (
        <section>
          <h3>Why</h3>
          <ul className="reasons">{explanation.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          <p className="source">{explanation.source === "model" ? "Worded by AI. Every number comes from the simulation and was checked." : "Written from the simulation's own numbers."}</p>
        </section>
      )}
      {explanation.cautions.length > 0 && <section className="caution" aria-label="What to be careful about">{explanation.cautions.map((x) => <p key={x}>{x}</p>)}</section>}
      {explore && <Best business={business} />}
      {actions && <section className="actions">{actions}</section>}
    </article>
  );
}

/** Every simulated future as a small bar chart: losses left of the line, gains right of it. */
function Spread({ outcome, currency }: { outcome: Outcome; currency: string }) {
  const { spread } = outcome;
  const lo = Math.min(0, spread[Math.floor(spread.length * 0.02)] ?? 0), hi = Math.max(0, spread[Math.ceil(spread.length * 0.98) - 1] ?? 0);
  const W = 328, H = 70, bins = 29;
  const bar = (hi - lo) / bins || 1;
  // Bins line up with zero, so no bar mixes losses and gains.
  const first = Math.floor(lo / bar), last = Math.ceil(hi / bar);
  const counts = Array.from({ length: Math.max(1, last - first) }, () => 0);
  for (const v of spread) { const i = Math.min(counts.length - 1, Math.max(0, Math.floor(v / bar) - first)); counts[i] = (counts[i] ?? 0) + 1; }
  const top = Math.max(...counts), w = W / counts.length, zero = -first * w;
  const worse = spread.filter((v) => v < 0).length;
  return (
    <svg className="spread num" viewBox={`0 0 ${W} ${H + 20}`} role="img" aria-label={`${worse} of ${spread.length} simulated futures make less profit, ${spread.length - worse} make the same or more`}>
      {counts.map((n, i) => n > 0 && <rect key={i} x={i * w + 0.75} width={Math.max(1, w - 1.5)} y={H - (n / top) * (H - 4)} height={(n / top) * (H - 4)} fill={i + first < 0 ? "var(--loss)" : "var(--gain)"} />)}
      <line x1={zero} x2={zero} y1={0} y2={H + 3} stroke="var(--ink)" strokeWidth="1.5" />
      <text x={Math.min(W - 60, Math.max(0, zero + 5))} y={10}>No change</text>
      <text x={0} y={H + 16}>{money(about(lo), currency, true)}</text>
      <text x={W} y={H + 16} textAnchor="end">{money(about(hi), currency, true)} a week</text>
    </svg>
  );
}

/** Tries a range of prices or staff numbers and shows where profit peaks. */
function Best({ business }: { business: Business }) {
  const [lever, setLever] = useState<"price" | "staff" | null>(null);
  const [points, setPoints] = useState<SweepPoint[] | null>(null);
  const [failed, setFailed] = useState(false);
  const asked = useRef(0);
  const go = async (l: "price" | "staff") => {
    const mine = ++asked.current;
    setLever(l); setPoints(null); setFailed(false);
    try { const got = await runSweep(business, l); if (mine === asked.current) setPoints(got); } catch { if (mine === asked.current) setFailed(true); }
  };
  const c = business.currency;
  const best = points?.reduce((m, p) => (p.profit > m.profit ? p : m));
  const edge = best && points && lever === "price" && best === points.at(-1);
  const name = (v: number) => (lever === "price" ? (v > 0 ? `+${v}%` : v < 0 ? `−${-v}%` : "Now") : String(v));
  const max = points ? Math.max(1, ...points.map((p) => Math.abs(p.profit))) : 1;
  return (
    <section>
      <h3>Find the best setting</h3>
      <div className="actions">
        <button className="btn plain small" aria-pressed={lever === "price"} onClick={() => go("price")}>Compare prices</button>
        <button className="btn plain small" aria-pressed={lever === "staff"} onClick={() => go("staff")}>Compare staff levels</button>
      </div>
      {lever && !points && !failed && <p className="note" style={{ marginTop: 10 }} role="status">Trying each option in the simulator</p>}
      {failed && <p className="note bad" style={{ marginTop: 10 }}>The comparison could not run. Try it again.</p>}
      {points && best && (
        <figure style={{ marginTop: 12 }}>
          <svg className="spread num" viewBox="0 0 328 118" role="img" aria-label={points.map((p) => `${name(p.value)}: ${money(about(p.profit), c, true)} a week`).join(", ")}>
            {points.map((p, i) => {
              const w = 328 / points.length, h = (Math.abs(p.profit) / max) * 36;
              return (
                <g key={p.value} transform={`translate(${i * w},0)`}>
                  <rect x={4} width={w - 8} y={p.profit >= 0 ? 54 - h : 54} height={Math.max(1.5, h)} fill={p.profit >= 0 ? "var(--gain)" : "var(--loss)"} opacity={p === best ? 1 : 0.45} />
                  <text x={w / 2} y={p.profit >= 0 ? 48 - h : 68 + h} textAnchor="middle" style={{ fontSize: 10.5, fontWeight: p === best ? 700 : 400 }}>{p.profit === 0 ? "0" : money(about(p.profit), c, true)}</text>
                  <text x={w / 2} y={116} textAnchor="middle" style={{ fontWeight: p === best ? 700 : 400, fill: "var(--ink)" }}>{name(p.value)}</text>
                </g>
              );
            })}
          </svg>
          <figcaption className="note">
            {lever === "price"
              ? best.value === 0 ? "Today's prices do best in this range." : `${name(best.value)} does best in this range.${edge ? " Profit is still rising at the edge, but customers may react more strongly than our data shows, so raise prices in small steps." : ""}`
              : `${best.value} ${business.staff.title}${best.value === 1 ? "" : "s"} on shift does best${best.value === business.staff.count ? ", the same as today" : ""}.`} Change in weekly profit.
          </figcaption>
        </figure>
      )}
    </section>
  );
}
