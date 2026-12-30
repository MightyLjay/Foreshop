"use client";
import { useEffect, useRef, useState } from "react";
import { WEEKDAY_NAMES, type Weekday } from "@/engine";
import { namesOf } from "@/insight";
import { clock, clockLabel, play } from "@/state/clock";
import { dayBounds, useShop } from "@/state/shop";
import { useClock, useMedia } from "./hooks";
import { spreadOut } from "./apart";
import { Icon } from "./Icon";
import { ViewSwitch } from "./StreetView";

const SPEEDS = [
  ["Slow", 20],
  ["Normal", 75],
  ["Fast", 300],
] as const;

/** The day as a timeline. Marks are the moments where the two shops part ways. */
export function Day() {
  const touring = useShop((s) => s.touring);
  const story = useShop((s) => s.story);
  const shop = useShop((s) => s.shop);
  const changed = useShop((s) => s.changed);
  const moment = useShop((s) => s.moment);
  const focus = useShop((s) => s.focus);
  const changes = useShop((s) => s.changes);
  const { show, look, setWeekday, tour, take, meet } = useShop.getState();
  const narrow = useMedia("(max-width: 900px)");
  const names = namesOf(changes);
  const { time, playing, held: waiting } = useClock(8);
  const track = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const shown = story !== null;
  useEffect(() => {
    if (!track.current) return;
    const watch = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    watch.observe(track.current);
    return () => watch.disconnect();
  }, [shown]);
  const { from, to } = dayBounds({ shop, changed, story });
  if (!story || !shop) return null;

  const part = (t: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
  const percent = (p: number) => `${(p * 100).toFixed(2)}%`,
    at = (t: number) => percent(part(t));
  const moments = story.moments;
  // Two moments can be minutes apart. Their marks still need room for a finger each.
  const places = spreadOut(
    moments.map((m) => part(m.time)),
    width ? Math.min(0.2, 24 / width) : 0,
  );
  const current = moment === null ? null : moments[moment];
  const ended = time >= to - 1;
  const step = (d: number) => {
    take();
    const next =
      moment === null
        ? d > 0
          ? moments.findIndex((m) => m.time > clock.time)
          : moments.findLastIndex((m) => m.time < clock.time)
        : moment + d;
    if (next >= 0 && next < moments.length) show(next);
  };
  const toggle = () => {
    take();
    if (ended) clock.time = from;
    play(ended || !clock.playing);
  };
  const speed = SPEEDS.reduce((a, s) => (Math.abs(s[1] - clock.rate) < Math.abs(a[1] - clock.rate) ? s : a))[0];
  const open = [...new Set([...shop.business.open.keys(), ...(changed?.open.keys() ?? [])])].filter(
    (d) => shop.business.open[d] || changed?.open[d],
  );

  const caption = current
    ? current.text
    : waiting
      ? "The day waits while you talk"
      : ended
        ? `${WEEKDAY_NAMES[story.weekday]} is over`
        : changed
          ? story.before.served === story.after.served && story.before.revenue === story.after.revenue
            ? "Both shops have the same day. Nothing in this change reaches a customer"
            : story.rival
              ? "One day as an example. Everybody picks the shop that suits them"
              : "The same customers visit both shops"
          : "Your shop on an ordinary day";
  return (
    <section className="card day" aria-label="The simulated day">
      <p className={`caption ${current ? `${current.side}-side` : ""}`}>
        <time className="num">{clockLabel(current ? current.time : time)}</time>
        <span aria-live="polite">{caption}</span>
      </p>
      <div className="track" ref={track}>
        <div className="bar">
          <i style={{ width: at(time) }} />
        </div>
        <input
          type="range"
          min={from}
          max={to}
          step={60}
          value={Math.min(to, Math.max(from, time))}
          aria-label="Time of day"
          aria-valuetext={clockLabel(time)}
          onChange={(e) => {
            take();
            clock.time = +e.target.value;
            if (moment !== null) show(null);
          }}
        />
        <span className="head" style={{ left: at(time) }} />
        {moments.map((m, i) => (
          <button
            key={m.time + m.kind + m.side}
            className={`mark ${m.side}`}
            style={{ left: percent(places[i]!) }}
            aria-pressed={moment === i}
            aria-label={`${clockLabel(m.time)}: ${m.text}`}
            title={`${clockLabel(m.time)}: ${m.text}`}
            onClick={() => {
              take();
              show(i);
            }}
          />
        ))}
      </div>
      <div className="controls num">
        <button className="icon" onClick={toggle} aria-label={playing && !ended ? "Pause" : "Play"}>
          <Icon name={playing && !ended ? "pause" : "play"} />
        </button>
        {moments.length > 0 && (
          <>
            <button className="icon" onClick={() => step(-1)} aria-label="Previous key moment">
              <Icon name="back" />
            </button>
            <button className="icon" onClick={() => step(1)} aria-label="Next key moment">
              <Icon name="next" />
            </button>
          </>
        )}
        <span className="now">{clockLabel(time)}</span>
        {moments.length > 0 && (
          <button className="btn plain small" onClick={() => (touring ? take() : (tour(true), show(0)))}>
            {touring ? "Stop the tour" : "Show key moments"}
          </button>
        )}
        {story.before.visits.length + story.after.visits.length > 0 && (
          <button id="meet" className="btn plain small" onClick={meet}>
            Meet a customer
          </button>
        )}
        <span className="gap" />
        {changed && (
          <span className="seg" role="group" aria-label="Look at">
            <button
              className="green"
              aria-pressed={focus === "today"}
              onClick={() => {
                take();
                look("today");
              }}
            >
              {names.today.short}
            </button>
            <button
              aria-pressed={focus === "wide"}
              onClick={() => {
                take();
                look("wide");
              }}
            >
              {story.rival && !narrow ? "All" : "Both"}
            </button>
            <button
              className="blue"
              aria-pressed={focus === "change"}
              onClick={() => {
                take();
                look("change");
              }}
            >
              {names.change.short}
            </button>
            {story.rival && (
              <button
                className="ochre"
                aria-pressed={focus === "rival"}
                onClick={() => {
                  take();
                  look("rival");
                }}
              >
                Rival
              </button>
            )}
          </span>
        )}
        <label>
          <span className="sr">Speed</span>
          <select
            value={speed}
            onChange={(e) => {
              take();
              clock.rate = SPEEDS.find((s) => s[0] === e.target.value)?.[1] ?? 75;
              if (moment !== null) show(null);
            }}
          >
            {SPEEDS.map(([n]) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr">Day of the week</span>
          <select
            value={story.weekday}
            onChange={(e) => {
              take();
              void setWeekday(+e.target.value as Weekday);
            }}
          >
            {open
              .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
              .map((d) => (
                <option key={d} value={d}>
                  {WEEKDAY_NAMES[d as Weekday]}
                </option>
              ))}
          </select>
        </label>
        <ViewSwitch />
      </div>
    </section>
  );
}
