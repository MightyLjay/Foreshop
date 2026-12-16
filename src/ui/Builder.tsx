"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WEEKDAY_NAMES, type OpenHours, type Weekday, type WeekNumbers } from "@/engine";
import { money } from "@/insight";
import {
  changeCurrency,
  changeKind,
  CURRENCIES,
  draftFrom,
  draftFromText,
  draftSchema,
  MAX_CUSTOMERS,
  signName,
  type Draft,
} from "@/insight/draft";
import { KINDS, kindOf } from "@/insight/kinds";
import { applySales, kindFromProducts } from "@/insight/sales";
import { shopX, type View } from "@/scene/views";
import { clock } from "@/state/clock";
import { useShop } from "@/state/shop";
import { buildShop } from "@/state/sim";
import { Choice, Num } from "./fields";
import { useMedia } from "./hooks";
import { Icon } from "./Icon";
import { Import } from "./Import";
import { call, readLocal, saveLocal } from "./local";
import { StreetView } from "./StreetView";

const WEEK = [1, 2, 3, 4, 5, 6, 0] as Weekday[];
const TIMES = Array.from({ length: 49 }, (_, i) => i / 2);
const clockName = (h: number) =>
  h === 24 || h === 0 ? "12 am" : `${Math.floor(h) % 12 || 12}${h % 1 ? ":30" : ""} ${h < 12 ? "am" : "pm"}`;
const FLOORS = [
  ["herringbone_parquet", "Parquet"],
  ["laminate_floor_02", "Wood planks"],
  ["floor_tiles_06", "Chequered tiles"],
] as const;
const WALLS = [
  ["long_white_tiles", "White tiles"],
  ["beige_wall_001", "Painted"],
  ["whitewashed_brick", "Pale brick"],
  ["oak_veneer_01", "Oak panels"],
] as const;
const COUNTERS = [
  ["oak_veneer_01", "Oak"],
  ["natural_walnut_veneer", "Walnut"],
  ["marble_01", "Marble"],
] as const;
const CUSTOM = "@custom";

function homeCurrency(): string {
  const region = typeof navigator === "undefined" ? "" : (navigator.language.split("-")[1] ?? "").toUpperCase();
  return (
    ({ PH: "₱", GB: "£", IN: "₹", JP: "¥" } as Record<string, string>)[region] ??
    (/^(DE|FR|ES|IT|PT|NL|IE|AT|BE|FI|GR)$/.test(region) ? "€" : "$")
  );
}

/** Builds a shop from a sentence, a sales file or a ready-made kind, while the street shows every change. */
export function Builder({
  editing,
  signedIn,
  ai,
}: {
  editing?: { id: string | null; draft: Draft | null };
  signedIn: boolean;
  ai: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(editing?.draft ?? null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"building" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [week, setWeek] = useState<WeekNumbers | null>(null);
  const narrow = useMedia("(max-width: 900px)");
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const shop = useShop((s) => s.shop);
  const local = editing && editing.id === null;

  // A guest's shop lives in this browser, so it can only be read after the page has loaded.
  useEffect(() => {
    if (!local) return;
    const id = setTimeout(() => {
      const mine = readLocal();
      if (mine) setDraft(mine);
      else router.replace("/new");
    }, 0);
    return () => clearTimeout(id);
  }, [local, router]);

  const checked = useMemo(() => (draft ? draftSchema.safeParse(draft) : null), [draft]);
  const problem = checked && !checked.success ? (checked.error.issues[0]?.message ?? "Something is missing") : null;
  const ticket = useRef(0);
  const asked = useRef(0);
  useEffect(() => {
    const d = draft ? (checked?.success ? checked.data : null) : { ...draftFrom(kindOf("cafe")), name: "Your Shop" };
    if (!d) return;
    const mine = ++ticket.current;
    const id = setTimeout(
      () => {
        buildShop(d).then(
          (r) => {
            if (mine !== ticket.current) return;
            useShop
              .getState()
              .preview({ id: null, name: d.name, business: r.business, style: d.style, role: "guest" }, r.story);
            clock.rate = 75;
            setWeek(draft ? r.week : null);
          },
          () => {
            if (mine === ticket.current) setError("The preview could not be updated. Change something to try again.");
          },
        );
      },
      shop ? 260 : 0,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shop` only decides the first delay
  }, [draft, checked]);

  const set = useCallback((change: Partial<Draft>) => {
    setError(null);
    setDraft((d) => (d ? { ...d, ...change } : d));
  }, []);
  const build = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || text.trim().length < 3) return;
    setBusy("building");
    setError(null);
    const currency = homeCurrency(),
      mine = ++asked.current;
    const made = await call<{ draft: Draft }>("/api/ai/design", "POST", { text, currency }).then(
      (r) => r.draft,
      () => draftFromText(text, currency),
    );
    // The owner may have picked a ready-made shop while this was loading. Their latest choice wins.
    if (mine !== asked.current) return;
    setBusy(null);
    setDraft(made);
  };
  const choose = (d: Draft | null) => {
    asked.current++;
    setBusy(null);
    setDraft(d);
    if (!d) setWeek(null);
  };
  const finish = async () => {
    if (!checked?.success || busy) return;
    setBusy("saving");
    setError(null);
    try {
      if (!signedIn) {
        saveLocal(checked.data);
        router.push("/my-shop");
        return;
      }
      if (editing?.id) {
        await call(`/api/shops/${editing.id}`, "PUT", { draft: checked.data });
        router.push(`/shop/${editing.id}`);
        router.refresh();
        return;
      }
      const { id } = await call<{ id: string }>("/api/shops", "POST", { draft: checked.data });
      router.push(`/shop/${id}`);
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : "The shop could not be saved. Try again.");
    }
  };

  // The customers entered are the owner's own count. If the staff entered could not have served them, one of the two is off.
  const days = draft?.open.filter(Boolean).length ?? 0;
  const perDay = week && days ? week.served / days : null;
  const tooFew = draft && perDay !== null && perDay < draft.customersPerDay * 0.85 ? Math.round(perDay) : null;

  const view = useMemo<View>(
    () => ({ target: [shopX(8.4, "today"), 1.95, -2.4], span: narrow ? 9.4 : 10.6, lift: 0.06, turn: 0.08 }),
    [narrow],
  );
  const inset = useMemo(
    () =>
      narrow
        ? {
            left: 0,
            right: 0,
            top: 46,
            bottom: typeof window === "undefined" ? 400 : Math.round(window.innerHeight * 0.6),
          }
        : { left: 500, right: 0, top: 40, bottom: 20 },
    [narrow],
  );

  return (
    <main className="street building">
      <StreetView view={view} inset={inset} still={still} drive />
      <section className="builder" aria-label="Build a shop">
        <header>
          <Link href="/" className="logo">
            Foreshop
          </Link>
          {draft && !editing && (
            <button className="link" onClick={() => choose(null)}>
              Start again
            </button>
          )}
        </header>
        {importing ? (
          <div className="body">
            <h1 className="wide-type">Use your real sales</h1>
            <p className="note">Foreshop reads what you sell, when people come and how busy each day is.</p>
            <Import
              onClose={() => setImporting(false)}
              onUse={(r) => {
                const start =
                  draft ??
                  draftFrom(
                    kindOf(kindFromProducts([...new Set(r.sales.map((s) => s.product))])),
                    r.currency ?? homeCurrency(),
                  );
                const base = r.currency && r.currency !== start.currency ? changeCurrency(start, r.currency) : start;
                setDraft(applySales(base, r));
                setImporting(false);
              }}
            />
          </div>
        ) : !draft ? (
          <div className="body">
            <h1 className="wide-type">Build your shop</h1>
            <form onSubmit={build}>
              <label htmlFor="describe" className="title">
                Describe it in a sentence or two
              </label>
              <textarea
                id="describe"
                rows={3}
                maxLength={600}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="A bakery in Cebu called Pan de Luz, 3 staff, about 120 customers a day"
              />
              {ai && <p className="note">AI reads this to set up the shop, so leave out personal details.</p>}
              <button className="btn solid" disabled={busy !== null || text.trim().length < 3}>
                {busy ? "Building" : "Build it"}
              </button>
            </form>
            <h2>Have sales records?</h2>
            <p className="note">A file from your till gives the most accurate shop.</p>
            <button className="btn plain" onClick={() => setImporting(true)}>
              Read a sales file
            </button>
            <h2>Or start from one of these</h2>
            <div className="ideas">
              {KINDS.map((k) => (
                <button key={k.id} onClick={() => choose(draftFrom(k, homeCurrency()))}>
                  {k.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="body">
              <Editor draft={draft} set={set} replace={setDraft} onImport={() => setImporting(true)} />
            </div>
            <footer>
              {problem ? (
                <p className="note bad" role="alert">
                  {problem}
                </p>
              ) : week ? (
                <p aria-live="polite">
                  An average week: <b>{Math.round(week.served).toLocaleString("en-US")}</b> customers,{" "}
                  <b>{money(week.revenue, draft.currency)}</b> in sales and{" "}
                  <b className={week.profit < 0 ? "loss" : ""}>{money(week.profit, draft.currency)}</b> profit.{" "}
                  {tooFew === null ? (
                    "Adjust anything that does not match your shop."
                  ) : (
                    <b>
                      With {draft.staff.count} on shift, only about {tooFew.toLocaleString("en-US")} of your{" "}
                      {Math.round(draft.customersPerDay).toLocaleString("en-US")} customers a day can be served. Check
                      the staff, opening hours and serving times.
                    </b>
                  )}
                </p>
              ) : (
                <p className="note">Working out an average week</p>
              )}
              {error && (
                <p className="note bad" role="alert">
                  {error}
                </p>
              )}
              <button className="btn solid" disabled={Boolean(problem) || busy !== null} onClick={finish}>
                {busy === "saving" ? "Opening" : editing ? "Save changes" : "Open this shop"}
              </button>
            </footer>
          </>
        )}
      </section>
    </main>
  );
}

function Section({
  title,
  sum,
  children,
  open = false,
}: {
  title: string;
  sum: string;
  children: React.ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open}>
      <summary>
        <h2>{title}</h2>
        <span>{sum}</span>
      </summary>
      <div className="inside">{children}</div>
    </details>
  );
}

function Editor({
  draft: d,
  set,
  replace,
  onImport,
}: {
  draft: Draft;
  set: (c: Partial<Draft>) => void;
  replace: (d: Draft) => void;
  onImport: () => void;
}) {
  const c = d.currency;
  const product = (i: number, change: Partial<Draft["products"][number]>) =>
    set({ products: d.products.map((p, j) => (j === i ? { ...p, ...change } : p)) });
  const prices = d.products.map((p) => p.price);
  const open = WEEK.filter((w) => d.open[w]);
  const firstOpen = d.open[open[0] ?? 1] ?? { from: 9, to: 17 };
  const same = open.every((w) => d.open[w]!.from === firstOpen.from && d.open[w]!.to === firstOpen.to);
  const day = (w: Weekday, h: OpenHours | null) => set({ open: d.open.map((x, i) => (i === w ? h : x)) });
  const times = (value: number, lo: number, hi: number) =>
    [...new Set([...TIMES.filter((t) => t >= lo && t <= hi), value])]
      .sort((a, b) => a - b)
      .map((t) => [t, clockName(t)] as const);
  const title = d.staff.title;
  return (
    <>
      <div className="name">
        <label htmlFor="shop-name" className="sr">
          Shop name
        </label>
        <input
          id="shop-name"
          className="wide-type"
          maxLength={40}
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
          onBlur={() => !d.name.trim() && set({ name: signName(kindOf(d.kind)) })}
        />
      </div>
      <div className="pairs">
        <Choice
          label="Kind of shop"
          value={d.kind}
          onChange={(v) => replace(changeKind(d, v))}
          options={KINDS.map((k) => [k.id, k.label] as const)}
        />
        <Choice
          label="Currency"
          value={c in CURRENCIES ? c : CUSTOM}
          onChange={(v) => v !== CUSTOM && replace(changeCurrency(d, v))}
          options={[
            ...Object.entries(CURRENCIES).map(([k, x]) => [k, `${x.label} (${k})`] as const),
            ...(c in CURRENCIES ? [] : [[CUSTOM, c] as const]),
          ]}
        />
      </div>
      {d.measured ? (
        <p className="tip">
          Fitted to {d.measured.sales.toLocaleString("en-US")} real sales over {d.measured.days} days. Costs, staff and
          rent are still guesses, so put in your own.
        </p>
      ) : (
        <p className="tip">
          These are typical numbers for this kind of shop. Put in your own, or{" "}
          <button className="link" onClick={onImport}>
            read them from a sales file
          </button>
          .
        </p>
      )}

      <Section
        title="What you sell"
        sum={`${d.products.length} ${d.products.length === 1 ? "product" : "products"}, ${money(Math.min(...prices), c)} to ${money(Math.max(...prices), c)}`}
        open
      >
        <div className="goods" role="group" aria-label="Products">
          <div className="head" aria-hidden="true">
            <span>Product</span>
            <span>Price</span>
            <span>Your cost</span>
            <span />
          </div>
          {d.products.map((p, i) => (
            <fieldset key={i}>
              <legend className="sr">{p.name || "New product"}</legend>
              <input
                aria-label="Product name"
                value={p.name}
                maxLength={40}
                onChange={(e) => product(i, { name: e.target.value })}
              />
              <Num
                hide
                label={`Price of ${p.name}`}
                value={p.price}
                min={0.01}
                max={1e6}
                onChange={(n) => n && product(i, { price: n })}
              />
              <Num
                hide
                label={`Cost of ${p.name} to you`}
                value={p.unitCost}
                max={1e6}
                onChange={(n) => n !== null && product(i, { unitCost: n })}
              />
              <button
                type="button"
                className="icon"
                aria-label={`Remove ${p.name}`}
                disabled={d.products.length < 2}
                onClick={() => set({ products: d.products.filter((_, j) => j !== i) })}
              >
                <Icon name="close" />
              </button>
              <div className="more">
                <label>
                  How often it sells
                  <input
                    type="range"
                    min={0.1}
                    max={10}
                    step={0.1}
                    value={p.popularity}
                    onChange={(e) => product(i, { popularity: +e.target.value })}
                  />
                </label>
                <Num
                  label="Made each morning"
                  value={p.dailyStock}
                  blank="To order"
                  whole
                  max={1e5}
                  onChange={(n) => product(i, { dailyStock: n })}
                />
              </div>
            </fieldset>
          ))}
        </div>
        <button
          className="btn plain small"
          disabled={d.products.length >= 16}
          onClick={() =>
            set({
              products: [
                ...d.products,
                {
                  name: "New product",
                  price: prices[0] ?? 5,
                  unitCost: d.products[0]?.unitCost ?? 2,
                  popularity: 4,
                  serveSeconds: d.products[0]?.serveSeconds ?? 45,
                  dailyStock: null,
                },
              ],
            })
          }
        >
          Add a product
        </button>
      </Section>

      <Section
        title="When you are open"
        sum={`${open.length} ${open.length === 1 ? "day" : "days"} a week, ${same ? `${clockName(firstOpen.from)} to ${clockName(firstOpen.to)}` : "hours vary"}`}
      >
        <div className="hours">
          {WEEK.map((w) => {
            const h = d.open[w] ?? null;
            return (
              <div key={w}>
                <label>
                  <input
                    type="checkbox"
                    checked={h !== null}
                    onChange={(e) => day(w, e.target.checked ? { ...firstOpen } : null)}
                  />
                  {WEEKDAY_NAMES[w]}
                </label>
                {h ? (
                  <>
                    <Choice
                      hide
                      label={`${WEEKDAY_NAMES[w]} opens`}
                      value={h.from}
                      options={times(h.from, 0, h.to - 0.5)}
                      onChange={(from) => day(w, { ...h, from })}
                    />
                    <span>to</span>
                    <Choice
                      hide
                      label={`${WEEKDAY_NAMES[w]} closes`}
                      value={h.to}
                      options={times(h.to, h.from + 0.5, 24)}
                      onChange={(to) => day(w, { ...h, to })}
                    />
                  </>
                ) : (
                  <span className="note">Closed</span>
                )}
              </div>
            );
          })}
        </div>
        {!same && (
          <button
            className="btn plain small"
            onClick={() => set({ open: d.open.map((x) => (x ? { ...firstOpen } : null)) })}
          >
            Use {WEEKDAY_NAMES[open[0] ?? 1]}&apos;s hours every day
          </button>
        )}
      </Section>

      <Section
        title="Customers"
        sum={`${Math.round(d.customersPerDay).toLocaleString("en-US")} a day, busiest on ${WEEKDAY_NAMES[d.busiestDay]}`}
      >
        <div className="pairs">
          <Num
            label="On an average day"
            value={d.customersPerDay}
            min={1}
            max={MAX_CUSTOMERS}
            onChange={(n) => n && set({ customersPerDay: n })}
          />
          <Num
            label="Items each one buys"
            value={d.itemsPerVisit}
            min={1}
            max={20}
            onChange={(n) => n && set({ itemsPerVisit: n })}
          />
          {!d.measured && (
            <Choice
              label="Busiest day"
              value={d.busiestDay}
              options={WEEK.map((w) => [w, WEEKDAY_NAMES[w]] as const)}
              onChange={(busiestDay) => set({ busiestDay })}
            />
          )}
          {!d.measured?.hourShape && (
            <Choice
              label="Busiest time"
              value={d.rhythm}
              options={[
                ["morning", "Morning"],
                ["midday", "Middle of the day"],
                ["evening", "Lunch and evening"],
                ["even", "Steady all day"],
              ]}
              onChange={(rhythm) => set({ rhythm })}
            />
          )}
          <Num
            label="Minutes they will queue"
            value={d.patienceMinutes}
            min={1}
            max={120}
            onChange={(n) => n && set({ patienceMinutes: n })}
          />
        </div>
      </Section>

      <Section title="Staff and bills" sum={`${d.staff.count} on shift, ${money(d.rentPerWeek, c)} a week in bills`}>
        <div className="pairs">
          <Num
            label="People on shift"
            value={d.staff.count}
            min={1}
            max={12}
            whole
            onChange={(n) => n && set({ staff: { ...d.staff, count: n } })}
          />
          <span className="fieldset">
            <label htmlFor="staff-title">What you call them</label>
            <input
              id="staff-title"
              maxLength={24}
              value={title}
              onChange={(e) => set({ staff: { ...d.staff, title: e.target.value } })}
              onBlur={() => !title.trim() && set({ staff: { ...d.staff, title: "assistant" } })}
            />
          </span>
          <Num
            label="Pay per hour"
            prefix={c}
            value={d.staff.wagePerHour}
            max={1e5}
            onChange={(n) => n !== null && set({ staff: { ...d.staff, wagePerHour: n } })}
          />
          <Num
            label="Rent and all other bills, per week"
            prefix={c}
            value={d.rentPerWeek}
            max={1e7}
            onChange={(n) => n !== null && set({ rentPerWeek: n })}
          />
        </div>
      </Section>

      <Section
        title="How it looks"
        sum={`${FLOORS.find(([k]) => k === d.style.floor)![1]}, ${WALLS.find(([k]) => k === d.style.backWall)![1].toLowerCase()}`}
      >
        <div className="pairs">
          <Choice
            label="Floor"
            value={d.style.floor}
            options={FLOORS}
            onChange={(floor) => set({ style: { ...d.style, floor } })}
          />
          <Choice
            label="Back wall"
            value={d.style.backWall}
            options={WALLS}
            onChange={(backWall) => set({ style: { ...d.style, backWall } })}
          />
          <Choice
            label="Counter"
            value={d.style.counter}
            options={COUNTERS}
            onChange={(counter) => set({ style: { ...d.style, counter } })}
          />
          <span className="fieldset">
            <label htmlFor="wall">Wall colour</label>
            <input
              id="wall"
              type="color"
              value={d.style.wallTint}
              onChange={(e) => set({ style: { ...d.style, wallTint: e.target.value } })}
            />
          </span>
          <Choice
            label="Plants"
            value={d.style.greenery}
            options={[
              [0, "None"],
              [1, "One"],
              [2, "Two"],
              [3, "Three"],
              [4, "Lots"],
            ]}
            onChange={(greenery) => set({ style: { ...d.style, greenery } })}
          />
          {d.style.service === "counter" && (
            <Num
              label="Seats"
              value={d.seats}
              max={60}
              whole
              onChange={(n) => n !== null && set({ seats: n, stayMinutes: n ? d.stayMinutes || 20 : 0 })}
            />
          )}
        </div>
      </Section>
    </>
  );
}
