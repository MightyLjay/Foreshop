import type { Metadata } from "next";
import accuracy from "../../../data/accuracy.json";
import scores from "../../../data/question-scores.json";
import { Plain } from "@/ui/Plain";

export const metadata: Metadata = {
  title: "How accurate is Foreshop?",
  description: "Foreshop's predictions checked against real shops, including the ones it got wrong.",
};

interface Window {
  from: string;
  to: string;
  actual: number;
  engine: number;
  low: number;
  high: number;
  inRange: boolean;
}
const month = (w: Window) =>
  new Date(`${w.from}T00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0)}%`;

/** Each hidden month: the predicted range as a band, the prediction as a line, what happened as a dot. */
function Months({ windows, label }: { windows: Window[]; label: string }) {
  const top = Math.max(...windows.flatMap((w) => [w.high, w.actual])) * 1.04;
  const x = (n: number) => `${(n / top) * 100}%`;
  return (
    <table className="months">
      <caption className="sr">{label}</caption>
      <thead>
        <tr>
          <th scope="col">28 days from</th>
          <th scope="col">
            <span className="sr">Predicted range and real customers</span>
          </th>
          <th scope="col">Predicted</th>
          <th scope="col">Really</th>
        </tr>
      </thead>
      <tbody>
        {windows.map((w) => (
          <tr key={w.from}>
            <th scope="row">{month(w)}</th>
            <td>
              <div className="lane" aria-hidden="true">
                <i style={{ left: x(w.low), width: x(w.high - w.low) }} />
                <b style={{ left: x(w.engine) }} />
                <em className={w.inRange ? "" : "miss"} style={{ left: x(w.actual) }} />
              </div>
            </td>
            <td>{w.engine.toLocaleString("en-US")}</td>
            <td className={w.inRange ? "" : "loss"}>
              {w.actual.toLocaleString("en-US")}
              <span className="sr">{w.inRange ? ", within the range" : ", outside the range"}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Errors({ e }: { e: { engine: number; recentAverage: number; repeatLastMonth: number; longAverage: number } }) {
  const rows: [string, number][] = [
    ["Foreshop", e.engine],
    ["Average of the last 8 weeks", e.recentAverage],
    ["Repeating last month", e.repeatLastMonth],
    ["Long-run average", e.longAverage],
  ];
  return (
    <dl className="errors">
      {rows.map(([name, n]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{n.toFixed(1)}%</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Proof() {
  const { bakery, coffee, prices } = accuracy;
  const first = scores.firstRun;
  const blind = [first.blind, first.blind2, first.blind3, first.blind4, first.blind5];
  const late = [first.blind3, first.blind4, first.blind5].reduce(
    (n, x) => ({ wrong: n.wrong + x.wrong, caught: n.caught + x.caught }),
    { wrong: 0, caught: 0 },
  );
  const total = Object.entries(scores.scores)
    .filter(([name]) => name.startsWith("rules"))
    .reduce((n, [, x]) => n + x.total, 0);
  return (
    <Plain>
      <h1 className="wide-type">Good with steady shops, unproven on prices</h1>
      <p className="lead">
        We hid real months of sales from Foreshop, asked it to predict them, then compared. These are all of the
        results, including the poor ones. The settings were fixed before the scores were seen. One has changed since,
        and the section on prices says why.
      </p>

      <h2>A bakery in Edinburgh: off by {bakery.monthError.engine}%</h2>
      <p>
        Customers here come steadily. The real number fell inside the predicted range in all {bakery.windows.length}{" "}
        hidden months. A plain average of the last eight weeks came even closer, at {bakery.monthError.recentAverage}%,
        so nobody needs a simulator to guess an ordinary month. This check only shows that the simulated shop has the
        right number of people in it before anything is changed.
      </p>
      <p className="key" aria-hidden="true">
        <span>
          <i className="band" />
          Predicted range
        </span>
        <span>
          <i className="line" />
          Prediction
        </span>
        <span>
          <i className="dot" />
          What really happened
        </span>
        <span>
          <i className="dot miss" />
          Outside the range
        </span>
      </p>
      <Months windows={bakery.windows} label="Bakery: predicted and real customers in each hidden month" />
      <p>Average error for a month of customers:</p>
      <Errors e={bakery.monthError} />

      <h2>A coffee machine in Ukraine: off by {coffee.monthError.engine}%</h2>
      <p>
        This seller has about ten customers a day and swings widely from month to month. Foreshop did about as well as
        the simple guesses and worse than the long-run average, and the real number landed inside its range in{" "}
        {coffee.inRange} of {coffee.windows.length} months. A very small shop should trust the range, not the single
        number.
      </p>
      <Months windows={coffee.windows} label="Coffee seller: predicted and real customers in each hidden month" />
      <p>Average error for a month of customers:</p>
      <Errors e={coffee.monthError} />

      <h2>Real price changes: one right, one wrong</h2>
      <p>
        The coffee seller changed its prices twice. Foreshop predicted both using only the sales from before each
        change.
      </p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Real price changes">
        <table className="prices">
          <thead>
            <tr>
              <th scope="col">What happened</th>
              <th scope="col">Price</th>
              <th scope="col">Predicted sales</th>
              <th scope="col">Real sales</th>
              <th scope="col">Direction</th>
            </tr>
          </thead>
          <tbody>
            {prices.map((p) => (
              <tr key={p.date}>
                <th scope="row">{p.label}</th>
                <td>{pct(p.priceChange)}</td>
                <td>
                  {pct(p.predicted)}{" "}
                  <span className="note">
                    ({pct(p.low)} to {pct(p.high)})
                  </span>
                </td>
                <td>{pct(p.actual)}</td>
                <td className={p.rightDirection ? "gain" : "loss"}>{p.rightDirection ? "Right" : "Wrong"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Two events cannot settle it, because sales at this seller move by about a third between ordinary months.
        Foreshop starts from an assumption instead: a 1% price rise loses a typical café about 1.2% of its customers.
      </p>
      <p>
        That number was 0.8 until December 2026.{" "}
        <a href="https://irle.berkeley.edu/wp-content/uploads/2016/11/Are-Local-Minimum-Wages-Absorbed-by-Price-Increases.pdf">
          Published research
        </a>{" "}
        puts it near 0.7 when every restaurant in a region raises prices together. One shop that does it alone loses
        more, because the place next door has not changed. With 0.8, almost every price rise looked like a good idea,
        which no owner should believe. We found no study that measures a single small shop, so 1.2 is a judgement, every
        result shows the range around it, and your own results replace it.
      </p>

      <h2>Your own shop is the test that matters</h2>
      <p>
        When you try a decision for real, enter the customers or sales from before and after. Foreshop shows whether its
        prediction held, then adjusts how strongly it thinks your customers react to prices. Busy, steady shops teach it
        more than quiet ones, so one noisy month barely moves it.
      </p>

      <h2>When there is a rival</h2>
      <p>
        A rival runs in the same simulator as your shop, with its own prices, hours, staff and seats. Every customer
        looks at both shops and picks one by price, waiting time, distance and habit. After your decision the rival
        tries four answers and takes the one that earns it most.
      </p>
      <p>
        This part is not proven. None of our sales records shows a rival, so how customers split and how a rival reacts
        are assumptions. They are set so that a copy of your shop next door takes about a tenth of your customers. For
        comparison, a supermarket{" "}
        <a href="https://ideas.repec.org/a/inm/ormksc/v25y2006i5p457-476.html">lost 17% of its sales volume</a> when a
        Wal-Mart opened nearby, and{" "}
        <a href="https://inrix.com/blog/qsr-study-shake-shack/">
          a traffic data company&apos;s study of burger restaurants
        </a>{" "}
        found 2% to 5% lost to a new one. Use it to compare choices, not as a forecast.
      </p>
      <p>
        The rival starts as a copy of your shop, apart from what you say about it, and it answers once. A real rival
        knows less than this one, may react out of pride or not at all, and can answer again.
      </p>

      <h2>What it leaves out</h2>
      <ul className="plain">
        <li>
          Whether a rival opens, it rains or an ad works. You say that it happens. For weather and ads you also say how
          many customers that brings or costs, because Foreshop cannot predict the number.
        </li>
        <li>New customers from further away who hear about a lower price. Only people already nearby are simulated.</li>
        <li>Slow changes in habits. It compares ordinary weeks, not the first days after a change.</li>
        <li>Holidays, staff for part of a day, closing in the middle of a day, and a second location.</li>
      </ul>

      <h2>Where AI is used</h2>
      <p>
        Tested code calculates every number. AI turns a typed question or description into settings, rewrites the
        explanation and speaks for the customers. An explanation containing a number the code did not produce is thrown
        away, and everything still works when AI is unavailable.
      </p>
      <p>
        AI requests contain what you type, word for word, along with the shop&apos;s prices, hours and results. Foreshop
        does not add the shop&apos;s name or your account details. On the free service used here, Google may use them to
        improve its products.
      </p>

      <h2>Does it understand the question?</h2>
      <p>
        Without AI, built-in rules read what you type. Five sets of 60 questions were written separately, without seeing
        those rules, and each set was scored once before the rules learned from it. In the order they were written, the
        rules got{" "}
        {blind
          .map((x) => x.right)
          .join(", ")
          .replace(/, (?=[^,]*$)/, " and ")}{" "}
        of 60 right. The third and fourth sets were harder on purpose: hurried phone messages full of slang, and long
        careful sentences with the numbers written as words. The fifth mixed twelve kinds of owner, from voice typing to
        memos.
      </p>
      <p>
        A wrong reading matters more than a missing one. When a word is not understood or a number had to be filled in,
        Foreshop asks “Do you mean…?” before it tests anything. In the third to fifth sets, that caught {late.caught} of
        the {late.wrong} misreadings.
      </p>
      <p>
        Two newer sets are only about rivals. The rules first got {first.blind6.right} of {first.blind6.total} right,
        and then {first.blind7.right} of {first.blind7.total} on a harder set. Of the{" "}
        {first.blind6.wrong + first.blind7.wrong} misreadings, {first.blind6.caught + first.blind7.caught} would have
        been caught by “Do you mean…?”.
      </p>
      <p>
        A later review went looking for everyday questions that still went wrong. It found {first.reviewed.quiet} that
        were tested as something else without asking. They are fixed, and Foreshop now also asks when a day, a time, an
        amount or a count in the question was not used, or when the question sets a condition that a test cannot keep,
        such as “only if it rains”.
      </p>
      <p>
        The rules now read or decline all {total} questions we have correctly. They were improved on those same
        questions, so the first scores are the fairer guide.
      </p>

      <h2>Data and method</h2>
      <p>
        The bakery and coffee sales are public records released for free use. The bakery file has no prices, so it could
        only test customer numbers. Every figure on this page can be recreated from the{" "}
        <a href="https://github.com/MightyLjay/Foreshop/blob/main/docs/ACCURACY.md">published code and data</a>.
      </p>
    </Plain>
  );
}
