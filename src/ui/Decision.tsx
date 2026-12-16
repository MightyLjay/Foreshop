"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { doubtAboutResult, type Usual } from "@/insight/doubts";
import type { Actual, Check } from "@/insight/reality";
import { Choice, Num } from "./fields";
import { call } from "./local";
import { Share } from "./SavedShop";
import { When } from "./When";

export interface DecisionView {
  id: string;
  question: string;
  headline: string;
  chance: number;
  futures: number;
  currency: string;
  verdict: "gain" | "loss" | "unclear";
  when: string;
  by: string | null;
  report: string | null;
  actual: Actual | null;
  check: Check | null;
  usual: Usual;
}
const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0)}%`;

export function Decision({ d, owner }: { d: DecisionView; owner: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Try again.");
    }
    setBusy(false);
  };
  const share = () =>
    run(async () => {
      const token = d.report ?? (await call<{ token: string }>(`/api/decisions/${d.id}/report`)).token;
      setLink(`${location.origin}/report/${token}`);
    });
  return (
    <li>
      <div className="what">
        <h2>{d.question}</h2>
        <p className={d.verdict}>{d.headline}</p>
        <p className="note">
          Better in {d.chance} of {d.futures} simulated futures. Saved <When at={d.when} />
          {d.by && ` by ${d.by}`}
        </p>
      </div>
      <div className="real">
        {d.check && d.actual ? (
          <Compare check={d.check} actual={d.actual} />
        ) : (
          !open && <p className="note">Not checked against real life yet.</p>
        )}
        {owner && open && (
          <Reality
            d={d}
            busy={busy}
            onCancel={() => setOpen(false)}
            onSave={(a) =>
              void run(async () => {
                await call(`/api/decisions/${d.id}/actual`, "PUT", a);
                setOpen(false);
              })
            }
          />
        )}
        {owner && !open && (
          <div className="actions">
            <button className={`btn small ${d.actual ? "plain" : "solid"}`} onClick={() => setOpen(true)}>
              {d.actual ? "Correct it" : "Enter what happened"}
            </button>
            {link === null ? (
              <button className="btn plain small" disabled={busy} onClick={() => void share()}>
                {d.report ? "Show report link" : "Share a report"}
              </button>
            ) : (
              <button
                className="btn plain small"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await call(`/api/decisions/${d.id}/report`, "DELETE");
                    setLink(null);
                  })
                }
              >
                Stop sharing
              </button>
            )}
            {sure ? (
              <button
                className="btn small danger"
                disabled={busy}
                onClick={() => void run(() => call(`/api/decisions/${d.id}`, "DELETE"))}
              >
                Delete for good
              </button>
            ) : (
              <button className="btn plain small" onClick={() => setSure(true)}>
                Delete
              </button>
            )}
          </div>
        )}
        {link && (
          <>
            <Share link={link} />
            <p className="note">Anyone with this link can see the shop&apos;s prices, costs and result.</p>
          </>
        )}
        {error && (
          <p className="note bad" role="alert">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

/** Prediction as a band, ordinary ups and downs as a paler one around it, and reality as a mark. */
function Compare({ check: c, actual }: { check: Check; actual: Actual }) {
  const lo = Math.min(0, c.expected.low, c.actual) - 3,
    hi = Math.max(0, c.expected.high, c.actual) + 3;
  const x = (v: number) => ((v - lo) / (hi - lo)) * 360;
  const what = actual.measure === "customers" ? "Customers" : "Sales";
  return (
    <figure>
      <svg
        className="spread num"
        viewBox="0 0 360 66"
        role="img"
        aria-label={`${what}: predicted ${pct(c.predicted.likely)}, expected between ${pct(c.expected.low)} and ${pct(c.expected.high)} with ordinary ups and downs, really ${pct(c.actual)}`}
      >
        <rect x={0} y={31} width={360} height={2} fill="var(--line)" />
        <rect
          x={x(c.expected.low)}
          y={24}
          width={x(c.expected.high) - x(c.expected.low)}
          height={16}
          rx={2}
          fill="var(--change)"
          opacity={0.14}
        />
        <rect
          x={x(c.predicted.low)}
          y={24}
          width={Math.max(3, x(c.predicted.high) - x(c.predicted.low))}
          height={16}
          rx={2}
          fill="var(--change)"
          opacity={0.28}
        />
        <rect x={x(c.predicted.likely) - 1.5} y={24} width={3} height={16} fill="var(--change)" />
        <line x1={x(0)} x2={x(0)} y1={20} y2={44} stroke="var(--ink)" strokeWidth={1} />
        <circle
          cx={x(c.actual)}
          cy={32}
          r={7}
          fill={c.inside ? "var(--gain)" : "var(--loss)"}
          stroke="var(--paper)"
          strokeWidth={2}
        />
        <text x={Math.min(270, Math.max(0, x(c.actual) - 40))} y={14} style={{ fill: "var(--ink)", fontWeight: 650 }}>
          Really {pct(c.actual)}
        </text>
        <text x={Math.min(250, Math.max(0, x(c.predicted.likely) - 50))} y={60}>
          Predicted {pct(c.predicted.likely)}
        </text>
      </svg>
      <figcaption>
        <b>{c.inside ? "Within the expected range." : "Outside the expected range."}</b> {what} changed by{" "}
        {pct(c.actual)} over {actual.weeks} {actual.weeks === 1 ? "week" : "weeks"}. The paler band allows for ordinary
        ups and downs of about {c.noise.toFixed(0)}%. {c.text}
      </figcaption>
    </figure>
  );
}

function Reality({
  d,
  busy,
  onSave,
  onCancel,
}: {
  d: DecisionView;
  busy: boolean;
  onSave: (a: Omit<Actual, "checkedAt">) => void;
  onCancel: () => void;
}) {
  const [measure, setMeasure] = useState<Actual["measure"]>(d.actual?.measure ?? "customers");
  const [before, setBefore] = useState<number | null>(d.actual?.before ?? null);
  const [after, setAfter] = useState<number | null>(d.actual?.after ?? null);
  const [weeks, setWeeks] = useState<number | null>(d.actual?.weeks ?? 4);
  const unit = measure === "customers" ? "customers" : "sales";
  const doubt =
    before && after && weeks ? doubtAboutResult({ measure, before, after, weeks }, d.usual, d.currency) : null;
  // Numbers that look wrong are only used once the owner has seen the question about them.
  const [asked, setAsked] = useState<string | null>(null);
  const confirming = doubt !== null && asked === doubt;
  return (
    <form
      className="reality"
      onSubmit={(e) => {
        e.preventDefault();
        if (!before || !after || !weeks) return;
        if (doubt && !confirming) setAsked(doubt);
        else onSave({ measure, before, after, weeks });
      }}
    >
      <div className="pairs">
        <Choice
          label="What can you count?"
          value={measure}
          options={[
            ["customers", "Customers"],
            ["sales", "Money taken"],
          ]}
          onChange={setMeasure}
        />
        <Num
          label="Full weeks since the change"
          value={weeks}
          min={1}
          max={52}
          whole
          onChange={(n) => n && setWeeks(n)}
        />
        <Num
          label={`Usual ${unit} a week before`}
          prefix={measure === "sales" ? d.currency : undefined}
          value={before}
          min={1}
          blank=""
          onChange={setBefore}
        />
        <Num
          label={`Average ${unit} a week since`}
          prefix={measure === "sales" ? d.currency : undefined}
          value={after}
          min={1}
          blank=""
          onChange={setAfter}
        />
      </div>
      <p className={doubt ? "note bad" : "note"} role="status">
        {doubt ?? "Leave out holiday weeks and weeks when something else changed."}
      </p>
      <div className="actions">
        <button className="btn solid small" disabled={busy || !before || !after || !weeks}>
          {busy ? "Comparing" : confirming ? "These are right, compare" : "Compare with the prediction"}
        </button>
        <button type="button" className="btn plain small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
