"use client";
import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useState } from "react";
import type { Insets, View } from "@/scene/views";
import { detectDisplay, showsPlan, useDisplay } from "@/state/display";
import { FloorPlan } from "./FloorPlan";

/** The 3D street is a large download, so the page is usable before it has arrived. */
const Scene = dynamic(() => import("@/scene/Scene").then((m) => m.Scene), { ssr: false });

/** If anything in the 3D street fails, the rest of the page goes on with the floor plan. */
class Guard extends Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Room for a headline above the floor plan and a line of text below it. In 3D the sky and the road leave that room. */
const BEHIND_WORDS: Insets = { left: 0, right: 0, top: 190, bottom: 130 };

/** The street behind every panel: in 3D where possible, and as a floor plan until then or instead. */
export function StreetView({
  view,
  inset,
  still,
  drive,
  shutter,
  onTake,
  poster = false,
  quiet = false,
}: {
  view: View;
  inset: Insets;
  still: boolean;
  drive: boolean;
  shutter?: string;
  onTake?: () => void;
  /** Shows a photo of the street instead of the floor plan. Used behind the first headline. */
  poster?: boolean;
  /** Keeps messages about the view off the screen. */
  quiet?: boolean;
}) {
  const display = useDisplay();
  const plan = showsPlan(display);
  const [covered, setCovered] = useState(false);
  const [progress, setProgress] = useState(0);
  const [slow, setSlow] = useState(false);
  const [told, setTold] = useState(false);
  const { set, choose, ready } = display;
  useEffect(() => {
    detectDisplay();
    return () => set({ ready: false });
  }, [set]);
  const fail = useCallback(() => set({ broken: true }), [set]);
  const drawn = useCallback(() => set({ ready: true }), [set]);
  const onSlow = useCallback(() => setSlow(true), []);

  const in3d = ready && !plan;
  // The floor plan stays until the 3D street has faded in over it.
  useEffect(() => {
    const id = setTimeout(() => setCovered(in3d), in3d ? 900 : 0);
    return () => clearTimeout(id);
  }, [in3d]);

  // Once started, the 3D street is kept, so switching back to it is instant.
  const [started, setStarted] = useState(false);
  if (!started && display.can3d && !plan) setStarted(true);
  const shared = { view, inset, still, ...(shutter ? { shutter } : {}) };
  const message =
    quiet || told
      ? null
      : display.can3d === false
        ? "This browser cannot show the 3D street, so you see the floor plan."
        : display.broken
          ? "The 3D street stopped working, so you see the floor plan."
          : slow && !plan
            ? "The 3D street is slow on this device."
            : null;
  // Good to know once. Only the slow street needs an answer, so only that stays.
  const passing = message !== null && !(slow && !plan);
  useEffect(() => {
    if (!passing) return;
    const id = setTimeout(() => setTold(true), 9000);
    return () => clearTimeout(id);
  }, [passing]);

  // Messages keep to the part of the screen that no panel covers.
  const free = {
    "--middle": `calc((100% + ${inset.left - inset.right}px) / 2)`,
    "--wall": `${inset.right}px`,
    "--floor": `${inset.bottom}px`,
  } as React.CSSProperties;

  return (
    <>
      {poster && !covered && (
        <picture className="poster">
          <source media="(max-width: 900px) and (max-aspect-ratio: 1)" srcSet="/street-tall.webp" />
          <img src="/street-wide.webp" alt="" fetchPriority="high" />
        </picture>
      )}
      {!poster && !covered && <FloorPlan {...shared} inset={quiet ? BEHIND_WORDS : inset} labels={!in3d} />}
      {started && !display.broken && (
        <div className={`scene ${in3d ? "in" : ""}`} inert={!in3d}>
          <Guard onFail={fail}>
            <Scene
              {...shared}
              drive={drive}
              paused={plan}
              onReady={drawn}
              onTake={onTake}
              onProgress={setProgress}
              onSlow={onSlow}
              onLost={fail}
            />
          </Guard>
        </div>
      )}
      {started && !ready && !plan && (
        <p className="opening" style={free}>
          <progress max={100} value={Math.max(4, progress)} aria-label="Loading the 3D street" />
          <span aria-hidden="true">{poster ? "Opening the street" : "Loading the 3D street"}</span>
        </p>
      )}
      {message && (
        <div className="opening told" role="status" style={free}>
          <span>{message}</span>
          {slow && !plan && (
            <button className="link" onClick={() => choose("plan")}>
              Use the floor plan
            </button>
          )}
          <button className="link" onClick={() => setTold(true)}>
            Close
          </button>
        </div>
      )}
    </>
  );
}

/** Switches between the two views. Hidden where there is only one. */
export function ViewSwitch() {
  const display = useDisplay();
  if (display.can3d !== true || display.broken) return null;
  const plan = showsPlan(display);
  if (!plan && !display.ready) return null;
  return (
    <button className="btn plain small" onClick={() => display.choose(plan ? "3d" : "plan")}>
      {plan ? "3D street" : "Floor plan"}
    </button>
  );
}
