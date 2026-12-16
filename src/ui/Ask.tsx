"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_STAFF, type Business, type Change } from "@/engine";
import { describeAll, describeChange, hourName, ideas, money } from "@/insight";
import { askQuestion } from "@/ask/client";
import type { Reading } from "@/ask/parse";
import { useShop } from "@/state/shop";

/** Where a decision starts: in your own words, from a suggestion, or with sliders. */
export function Ask() {
  const shop = useShop((s) => s.shop);
  const changes = useShop((s) => s.changes);
  const error = useShop((s) => s.error);
  const { test, clear, find } = useShop.getState();
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  /** What Foreshop thinks was meant, waiting for a yes. */
  const [check, setCheck] = useState<Extract<Reading, { ok: true }> | null>(null);
  const [reading, setReading] = useState(false);
  const [manual, setManual] = useState(false);
  const asked = useRef(0);
  const suggestions = useMemo(
    () =>
      shop
        ? ideas(shop.business)
            .filter((i) => JSON.stringify(i.changes) !== JSON.stringify(changes))
            .slice(0, 4)
        : [],
    [shop, changes],
  );
  if (!shop) return null;
  const b = shop.business;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // A test that is still running does not stop a new question. The store drops the older result.
    if (reading) return;
    setNote(null);
    setCheck(null);
    setReading(true);
    const mine = ++asked.current;
    const r = await askQuestion(text, b);
    // A suggestion or the sliders may have been used while this was being read. The latest choice wins.
    if (mine !== asked.current) return;
    setReading(false);
    if (!r.ok && r.goal) {
      setText("");
      void find(r.goal);
      return;
    }
    if (!r.ok) {
      setNote(r.message);
      return;
    }
    if (!r.sure) {
      setCheck(r);
      return;
    }
    run(text, r.changes);
    if (r.note) setNote(r.note);
  };
  const run = (question: string, list: Change[]) => {
    asked.current++;
    setReading(false);
    setNote(null);
    setCheck(null);
    setText("");
    setManual(false);
    void test(question, list);
  };

  if (manual) return <Levers business={b} onRun={(c) => run(describeAll(b, c), c)} onClose={() => setManual(false)} />;
  return (
    <section className="card ask" aria-label="Ask a question">
      {changes.length > 0 ? (
        <div className="current" style={{ marginBottom: 12 }}>
          <div>
            <span className="note">Testing</span>
            <strong>
              {changes
                .map((c) => describeChange(b, c))
                .join(", and ")
                .replace(/, and (\w)/g, (_, x: string) => `, and ${x.toLowerCase()}`)}
            </strong>
          </div>
          <button className="btn plain small" onClick={() => void clear()}>
            Clear
          </button>
        </div>
      ) : (
        <label className="title" htmlFor="question">
          What are you thinking of changing?
        </label>
      )}
      <form className="field" onSubmit={submit}>
        <input
          id="question"
          type="text"
          autoComplete="off"
          maxLength={200}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCheck(null);
          }}
          placeholder={changes.length ? "Ask about something else" : "Raise coffee prices by 10%"}
          aria-label="Your question"
          aria-describedby="ask-note"
        />
        <button className="btn solid" disabled={reading || text.trim().length < 3}>
          {reading ? "Reading" : "Test it"}
        </button>
      </form>
      <p
        id="ask-note"
        role="status"
        className={`note ${error ? "bad" : ""}`}
        style={{ marginTop: note || error ? 9 : 0 }}
      >
        {note ?? error}
      </p>
      {check && (
        <div className="check" role="group" aria-label="Is this what you mean?">
          <p>
            {"Do you mean: "}
            <strong>{describeAll(b, check.changes)}</strong>?
          </p>
          {check.note && <p className="note">{check.note}</p>}
          {check.changes.some((c) => "guessed" in c && c.guessed) && (
            <p className="note">
              Your question left out a number, so this uses a typical one. Add yours to the question if you know it.
            </p>
          )}
          <div className="actions">
            <button className="btn solid small" autoFocus onClick={() => run(text, check.changes)}>
              Yes, test it
            </button>
            <button
              className="btn plain small"
              onClick={() => {
                setCheck(null);
                document.getElementById("question")?.focus();
              }}
            >
              Change the words
            </button>
          </div>
        </div>
      )}
      {!check && (
        <div className="ideas">
          {suggestions.map((i) => (
            <button key={i.question} onClick={() => run(i.question, i.changes)}>
              {i.question}
            </button>
          ))}
        </div>
      )}
      <div className="foot">
        <button className="link" onClick={() => setManual(true)}>
          Set it with sliders
        </button>
        <button
          className="link"
          onClick={() => {
            asked.current++;
            setNote(null);
            setCheck(null);
            void find({ find: "anything" });
          }}
        >
          Find what could earn more
        </button>
      </div>
    </section>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}%`;

/** A slider from −`most`% to +`most`%. It shows the new amount when there is one, so nobody has to work it out. */
function Percent({
  id,
  label,
  value,
  most,
  now,
  currency = "$",
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  most: number;
  now?: number;
  currency?: string;
  onChange: (n: number) => void;
}) {
  const shown = now ? money(now * (1 + value / 100), currency) : signed(value);
  return (
    <div className="lever">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={-most}
        max={most}
        step={5}
        value={value}
        aria-valuetext={shown}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>{shown}</output>
    </div>
  );
}

function Levers({
  business: b,
  onRun,
  onClose,
}: {
  business: Business;
  onRun: (c: Change[]) => void;
  onClose: () => void;
}) {
  const open = b.open.flatMap((h, d) => (h ? [{ d, ...h }] : []));
  const latest = open.length ? Math.max(...open.map((h) => h.to)) : 17;
  const [product, setProduct] = useState("all");
  const [percent, setPercent] = useState(0);
  const [staff, setStaff] = useState(b.staff.count);
  const [to, setTo] = useState(latest);
  const [stock, setStock] = useState(0);
  const [seats, setSeats] = useState(b.seats);
  const [rent, setRent] = useState(0);
  const [wage, setWage] = useState(0);
  const [goods, setGoods] = useState(0);
  const [visitors, setVisitors] = useState(0);
  const rentNow = b.fixedCostPerDay * 7,
    sitting = b.stayMinutes > 0 && b.seats > 0;
  useEffect(() => {
    document.getElementById("lever-product")?.focus();
  }, []);

  const changes: Change[] = [];
  if (percent) changes.push({ type: "price", product, percent });
  if (staff !== b.staff.count) changes.push({ type: "staff", count: staff });
  // Closing earlier leaves days that already end sooner alone, and closing later never shortens one.
  if (to !== latest) {
    const groups = new Map<string, Extract<Change, { type: "hours" }>>();
    for (const h of open) {
      const end = Math.max(h.from + 1, to < latest ? Math.min(h.to, to) : Math.max(h.to, to));
      if (end === h.to) continue;
      const key = `${h.from}-${end}`,
        g = groups.get(key) ?? { type: "hours" as const, days: [], from: h.from, to: end };
      g.days.push(h.d as 0);
      groups.set(key, g);
    }
    changes.push(...groups.values());
  }
  if (stock) changes.push({ type: "stock", product: "all", percent: stock });
  if (seats !== b.seats) changes.push({ type: "seats", count: seats });
  if (rent) changes.push({ type: "rent", perWeek: Math.round(rentNow * (1 + rent / 100)) });
  if (wage) changes.push({ type: "wage", perHour: Math.round(b.staff.wagePerHour * (100 + wage)) / 100 });
  if (goods) changes.push({ type: "unitCost", product: "all", percent: goods });
  if (visitors) changes.push({ type: "visitors", percent: visitors, because: "other" });
  const chosen = b.products.find((p) => p.id === product);

  return (
    <form
      className="card ask"
      aria-label="Set a change with sliders"
      onSubmit={(e) => {
        e.preventDefault();
        if (changes.length) onRun(changes);
      }}
    >
      <div className="current" style={{ marginBottom: 14 }}>
        <strong>Set your change</strong>
        <button type="button" className="btn plain small" onClick={onClose}>
          Type it instead
        </button>
      </div>
      <div className="levers num">
        <div className="lever">
          <label htmlFor="lever-product">Price of</label>
          <select
            id="lever-product"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            style={{ gridColumn: "2 / 4" }}
          >
            <option value="all">Everything</option>
            {b.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="lever">
          <label htmlFor="lever-price">Change</label>
          <input
            id="lever-price"
            type="range"
            min={-25}
            max={25}
            value={percent}
            onChange={(e) => setPercent(+e.target.value)}
          />
          <output>
            {chosen
              ? money(chosen.price * (1 + percent / 100), b.currency)
              : `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent)}%`}
          </output>
        </div>
        <div className="lever">
          <span id="lever-staff">On shift</span>
          <span className="stepper" role="group" aria-labelledby="lever-staff">
            <button type="button" aria-label="One fewer" disabled={staff <= 1} onClick={() => setStaff(staff - 1)}>
              −
            </button>
            <button
              type="button"
              aria-label="One more"
              disabled={staff >= MAX_STAFF}
              onClick={() => setStaff(staff + 1)}
            >
              +
            </button>
          </span>
          <output>{staff}</output>
        </div>
        <div className="lever">
          <label htmlFor="lever-to">Close at</label>
          <input
            id="lever-to"
            type="range"
            min={Math.max(1, latest - 5)}
            max={24}
            step={latest % 1 ? 0.5 : 1}
            value={to}
            onChange={(e) => setTo(+e.target.value)}
          />
          <output>{hourName(to)}</output>
        </div>
        {b.products.some((p) => p.dailyStock !== null) && (
          <div className="lever">
            <label htmlFor="lever-stock">Daily stock</label>
            <input
              id="lever-stock"
              type="range"
              min={-50}
              max={50}
              step={5}
              value={stock}
              onChange={(e) => setStock(+e.target.value)}
            />
            <output>{signed(stock)}</output>
          </div>
        )}
        <details className="more">
          <summary>Costs, seats and customers</summary>
          <div className="levers">
            {sitting && (
              <div className="lever">
                <span id="lever-seats">Seats</span>
                <span className="stepper" role="group" aria-labelledby="lever-seats">
                  <button
                    type="button"
                    aria-label="Two fewer"
                    disabled={seats <= 1}
                    onClick={() => setSeats(Math.max(1, seats - 2))}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Two more"
                    disabled={seats >= 80}
                    onClick={() => setSeats(seats + 2)}
                  >
                    +
                  </button>
                </span>
                <output>{seats}</output>
              </div>
            )}
            <Percent id="lever-goods" label="Supplies" value={goods} most={30} onChange={setGoods} />
            <Percent
              id="lever-wage"
              label="Hourly pay"
              value={wage}
              most={40}
              now={b.staff.wagePerHour}
              currency={b.currency}
              onChange={setWage}
            />
            {rentNow > 0 && (
              <Percent
                id="lever-rent"
                label="Weekly bills"
                value={rent}
                most={50}
                now={rentNow}
                currency={b.currency}
                onChange={setRent}
              />
            )}
            <Percent id="lever-visitors" label="Visitors" value={visitors} most={50} onChange={setVisitors} />
            <p className="note">
              Visitors change when a rival opens, an ad works or it rains. You choose how many, because nobody can
              predict that.
            </p>
          </div>
        </details>
      </div>
      <button className="btn solid" style={{ marginTop: 16, width: "100%" }} disabled={!changes.length}>
        Test this change
      </button>
    </form>
  );
}
