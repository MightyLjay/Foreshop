"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_STAFF, type Business, type Change } from "@/engine";
import { closesAt, describeAll, describeChange, hourName, ideas, leverChanges, leversAtRest, money } from "@/insight";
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
              {[
                ...changes.filter((c) => c.type === "rival").map((c) => describeChange(b, c)),
                changes
                  .filter((c) => c.type !== "rival")
                  .map((c) => describeChange(b, c))
                  .join(", and ")
                  .replace(/, and (\w)/g, (_, x: string) => `, and ${x.toLowerCase()}`),
              ]
                .filter(Boolean)
                .join(". ")}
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
  const [levers, setLevers] = useState(() => leversAtRest(b));
  const { product, percent, staff, to, stock, seats, rent, wage, goods, visitors, rival, rivalPrice } = levers;
  const set = (part: Partial<typeof levers>) => setLevers((now) => ({ ...now, ...part }));
  const latest = closesAt(b),
    rentNow = b.fixedCostPerDay * 7,
    sitting = b.stayMinutes > 0 && b.seats > 0;
  useEffect(() => {
    document.getElementById("lever-product")?.focus();
  }, []);

  const changes = leverChanges(b, levers);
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
            onChange={(e) => set({ product: e.target.value })}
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
            onChange={(e) => set({ percent: +e.target.value })}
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
            <button
              type="button"
              aria-label="One fewer"
              disabled={staff <= 1}
              onClick={() => set({ staff: staff - 1 })}
            >
              −
            </button>
            <button
              type="button"
              aria-label="One more"
              disabled={staff >= MAX_STAFF}
              onClick={() => set({ staff: staff + 1 })}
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
            onChange={(e) => set({ to: +e.target.value })}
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
              onChange={(e) => set({ stock: +e.target.value })}
            />
            <output>{signed(stock)}</output>
          </div>
        )}
        <details className="more">
          <summary>A rival next door</summary>
          <div className="levers">
            <div className="lever">
              <label htmlFor="lever-rival">Rival</label>
              <select
                id="lever-rival"
                value={rival}
                onChange={(e) => set({ rival: e.target.value as typeof rival })}
                style={{ gridColumn: "2 / 4" }}
              >
                <option value="none">None</option>
                <option value="opens">Opens next door</option>
                <option value="there">Is already next door</option>
              </select>
            </div>
            {rival !== "none" && (
              <Percent
                id="lever-rival-price"
                label="Its prices"
                value={rivalPrice}
                most={30}
                onChange={(rivalPrice) => set({ rivalPrice })}
              />
            )}
            <p className="note">
              {rival === "there" && !changes.length
                ? "Set a change of your own too, so there is something for the rival to answer."
                : "The rival is a copy of your shop. It sees what you change and picks the answer that pays it best."}
            </p>
          </div>
        </details>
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
                    onClick={() => set({ seats: Math.max(1, seats - 2) })}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Two more"
                    disabled={seats >= 80}
                    onClick={() => set({ seats: seats + 2 })}
                  >
                    +
                  </button>
                </span>
                <output>{seats}</output>
              </div>
            )}
            <Percent id="lever-goods" label="Supplies" value={goods} most={30} onChange={(goods) => set({ goods })} />
            <Percent
              id="lever-wage"
              label="Hourly pay"
              value={wage}
              most={40}
              now={b.staff.wagePerHour}
              currency={b.currency}
              onChange={(wage) => set({ wage })}
            />
            {rentNow > 0 && (
              <Percent
                id="lever-rent"
                label="Weekly bills"
                value={rent}
                most={50}
                now={rentNow}
                currency={b.currency}
                onChange={(rent) => set({ rent })}
              />
            )}
            <Percent
              id="lever-visitors"
              label="Visitors"
              value={visitors}
              most={50}
              onChange={(visitors) => set({ visitors })}
            />
            <p className="note">
              Visitors change when an ad works, an event is on or it rains. You choose how many, because nobody can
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
