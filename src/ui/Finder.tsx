"use client";
import { about, describeAll, goalTitle, money, verdictFor, type Option } from "@/insight";
import { useShop } from "@/state/shop";
import { Icon } from "./Icon";

/** Many choices tried at once. Each shows its whole range, so a gain that could also be a loss never looks like a sure thing. */
export function Finder() {
  const shop = useShop((s) => s.shop);
  const finding = useShop((s) => s.finding);
  const outcome = useShop((s) => s.outcome);
  const { test, stopFinding } = useShop.getState();
  if (!shop || !finding) return null;
  const b = shop.business,
    { goal, options, failed } = finding;
  const done = options.every((o) => o.result),
    tried = options.filter((o) => o.result);
  const ranked =
    goal.find === "anything" && done ? [...options].sort((x, y) => y.result!.likely - x.result!.likely) : options;
  const { pick, text } = verdictFor(options, b.currency);
  const lo = Math.min(0, ...tried.map((o) => o.result!.low)),
    hi = Math.max(0, ...tried.map((o) => o.result!.high));
  const at = (v: number) => `${hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50}%`;
  const run = (o: Option) => void test(describeAll(b, o.changes), o.changes);
  return (
    <article className="receipt finder" aria-label="Choices compared">
      <header>
        <h2 className="wide-type">{goalTitle(goal, b)}</h2>
        <button
          className="icon"
          aria-label={outcome ? "Back to the result" : "Close the comparison"}
          onClick={stopFinding}
        >
          <Icon name="close" />
        </button>
      </header>
      <p className="sub" role="status">
        {failed
          ? "The comparison stopped. Ask again to retry."
          : done
            ? text
            : `Trying ${Math.min(options.length, tried.length + 1)} of ${options.length} in the simulator`}
      </p>
      <p className="scale num" aria-hidden="true">
        <span>{tried.length ? money(about(lo), b.currency, true) : ""}</span>
        <span>{tried.length ? money(about(hi), b.currency, true) : ""}</span>
      </p>
      <ul>
        {ranked.map((o) => {
          const r = o.result,
            today = !o.changes.length;
          const inside = (
            <>
              <span className="name">{o.label}</span>
              <span className="num">{!r ? "" : today ? "0" : money(about(r.likely), b.currency, true)}</span>
              <span className="range" aria-hidden="true">
                {tried.length > 0 && <u style={{ left: at(0) }} />}
                {r && !today && (
                  <>
                    <i style={{ left: at(r.low), right: `calc(100% - ${at(r.high)})` }} />
                    <b className={r.likely < 0 ? "down" : ""} style={{ left: at(r.likely) }} />
                  </>
                )}
              </span>
            </>
          );
          return (
            <li key={o.label} className={o === pick ? "pick" : undefined}>
              {today ? (
                <div>{inside}</div>
              ) : (
                <button
                  disabled={!r}
                  onClick={() => run(o)}
                  aria-label={
                    r
                      ? `Test “${o.label}”: ${money(about(r.likely), b.currency, true)} a week, between ${money(about(r.low), b.currency, true)} and ${money(about(r.high), b.currency, true)}`
                      : `${o.label}, not tried yet`
                  }
                >
                  {inside}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="source">
        Change in weekly profit. The bar covers the middle 80% of simulated futures and the mark is the average. Choose
        a row to watch it.
      </p>
      {goal.find === "price" && (
        <p className="source">Price reactions are the least proven part of Foreshop, so move in small steps.</p>
      )}
    </article>
  );
}
