import type { Metadata } from "next";
import accuracy from "../../../data/accuracy.json";
import scores from "../../../data/question-scores.json";
import { Plain } from "@/ui/Plain";

export const metadata: Metadata = { title: "How accurate is Foreshop?", description: "Foreshop's predictions checked against real shops, including the ones it got wrong." };

interface Window { from: string; to: string; actual: number; engine: number; low: number; high: number; inRange: boolean }
const month = (w: Window) => new Date(`${w.from}T00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0)}%`;

/** Each hidden month: the predicted range as a band, the prediction as a line, what happened as a dot. */
function Months({ windows, label }: { windows: Window[]; label: string }) {
  const top = Math.max(...windows.flatMap((w) => [w.high, w.actual])) * 1.04;
  const x = (n: number) => `${(n / top) * 100}%`;
  return (
    <table className="months">
      <caption className="sr">{label}</caption>
      <thead><tr><th scope="col">28 days from</th><th scope="col"><span className="sr">Predicted range and real customers</span></th><th scope="col">Predicted</th><th scope="col">Really</th></tr></thead>
      <tbody>{windows.map((w) => (
        <tr key={w.from}>
          <th scope="row">{month(w)}</th>
          <td><div className="lane" aria-hidden="true"><i style={{ left: x(w.low), width: x(w.high - w.low) }} /><b style={{ left: x(w.engine) }} /><em className={w.inRange ? "" : "miss"} style={{ left: x(w.actual) }} /></div></td>
          <td>{w.engine.toLocaleString("en-US")}</td>
          <td className={w.inRange ? "" : "loss"}>{w.actual.toLocaleString("en-US")}<span className="sr">{w.inRange ? ", within the range" : ", outside the range"}</span></td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function Errors({ e, names = ["Foreshop", "Repeating last month", "Using the long-run average"] }: { e: { engine: number; repeatLastMonth: number; longAverage: number }; names?: string[] }) {
  return <dl className="errors">{[e.engine, e.repeatLastMonth, e.longAverage].map((n, i) => <div key={names[i]}><dt>{names[i]}</dt><dd>{n.toFixed(1)}%</dd></div>)}</dl>;
}

export default function Proof() {
  const { bakery, coffee, prices } = accuracy;
  const first = scores.firstRun;
  return (
    <Plain>
      <h1 className="wide-type">Good with steady shops, unproven on prices</h1>
      <p className="lead">We hid real months of sales from Foreshop, asked it to predict them, then compared. These are all of the results, including the poor ones. The settings were fixed before the scores were seen and have not been tuned since.</p>

      <h2>A bakery in Edinburgh: off by {bakery.monthError.engine}%</h2>
      <p>Customers here come steadily, and Foreshop beat both simple ways of guessing next month. The real number fell inside the predicted range in all {bakery.windows.length} hidden months.</p>
      <p className="key" aria-hidden="true"><span><i className="band" />Predicted range</span><span><i className="line" />Prediction</span><span><i className="dot" />What really happened</span><span><i className="dot miss" />Outside the range</span></p>
      <Months windows={bakery.windows} label="Bakery: predicted and real customers in each hidden month" />
      <p>Average error for a month of customers:</p>
      <Errors e={bakery.monthError} />

      <h2>A coffee machine in Ukraine: off by {coffee.monthError.engine}%</h2>
      <p>This seller has about ten customers a day and swings widely from month to month. Foreshop did slightly worse than simply using the long-run average, and the real number landed inside its range in {coffee.inRange} of {coffee.windows.length} months. A very small shop should trust the range, not the single number.</p>
      <Months windows={coffee.windows} label="Coffee seller: predicted and real customers in each hidden month" />
      <p>Average error for a month of customers:</p>
      <Errors e={coffee.monthError} />

      <h2>Real price changes: one right, one wrong</h2>
      <p>The coffee seller changed its prices twice. Foreshop predicted both using only the sales from before each change.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Real price changes">
        <table className="prices">
          <thead><tr><th scope="col">What happened</th><th scope="col">Price</th><th scope="col">Predicted sales</th><th scope="col">Real sales</th><th scope="col">Direction</th></tr></thead>
          <tbody>{prices.map((p) => <tr key={p.date}><th scope="row">{p.label}</th><td>{pct(p.priceChange)}</td><td>{pct(p.predicted)} <span className="note">({pct(p.low)} to {pct(p.high)})</span></td><td>{pct(p.actual)}</td><td className={p.rightDirection ? "gain" : "loss"}>{p.rightDirection ? "Right" : "Wrong"}</td></tr>)}</tbody>
        </table>
      </div>
      <p>Two events cannot settle it, because sales at this seller move by about a third between ordinary months. Foreshop starts from published research on food prices instead, where a 1% rise loses about 0.8% of sales, and says so when a change goes beyond what it has checked.</p>

      <h2>Your own shop is the test that matters</h2>
      <p>When you try a decision for real, enter the customers or sales from before and after. Foreshop shows whether its prediction held, then adjusts how strongly it thinks your customers react to prices. Busy, steady shops teach it more than quiet ones, so one noisy month barely moves it.</p>

      <h2>What it leaves out</h2>
      <ul className="plain">
        <li>Weather, holidays, competitors and advertising.</li>
        <li>New customers who hear about a lower price. Only people already nearby are simulated.</li>
        <li>Slow changes in habits. It compares ordinary weeks, not the first days after a change.</li>
        <li>Anything outside prices, opening hours, staffing, products and stock.</li>
      </ul>

      <h2>Where AI is used</h2>
      <p>Tested code calculates every number. AI turns a typed question or description into settings, rewrites the explanation and speaks for the customers. An explanation containing a number the code did not produce is thrown away, and everything still works when AI is unavailable.</p>
      <p>Without AI, built-in rules read questions. On the first try they understood {first.main.right} of {first.main.total} ordinary questions but only {first.messy.right} of {first.messy.total} messy ones. A later review added {first.tricky.total} questions they had misread, such as a discount for students only, and {first.fresh.total} new ones, of which they understood {first.fresh.right} on the first try.</p>
      <p>They now answer or decline all {first.main.total + first.messy.total + first.tricky.total + first.fresh.total} correctly. They were improved on those same questions, so the first scores are the fairer guide. When a question asks for something the simulator cannot test, Foreshop says so instead of testing something close to it.</p>
      <p>AI requests contain what you type, word for word, along with the shop&apos;s prices, hours and results. Foreshop does not add the shop&apos;s name or your account details. On the free service used here, Google may use them to improve its products.</p>

      <h2>Data and method</h2>
      <p>The bakery and coffee sales are public records released for free use. The bakery file has no prices, so it could only test customer numbers. Every figure on this page can be recreated from the <a href="https://github.com/MightyLjay/Foreshop/blob/main/docs/ACCURACY.md">published code and data</a>.</p>
    </Plain>
  );
}
