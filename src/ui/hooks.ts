"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { clock } from "@/state/clock";

/** Reads the shop clock a few times a second. Enough for text, far cheaper than every frame. */
export function useClock(perSecond = 5): { time: number; playing: boolean; held: boolean } {
  const [now, setNow] = useState({ time: clock.time, playing: clock.playing, held: clock.held });
  useEffect(() => {
    const id = setInterval(
      () =>
        setNow((n) =>
          n.time === clock.time && n.playing === clock.playing && n.held === clock.held
            ? n
            : { time: clock.time, playing: clock.playing, held: clock.held },
        ),
      1000 / perSecond,
    );
    return () => clearInterval(id);
  }, [perSecond]);
  return now;
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (change) => {
      const m = matchMedia(query);
      m.addEventListener("change", change);
      return () => m.removeEventListener("change", change);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

/** Height of an element, kept current. */
export function useHeight(ref: React.RefObject<HTMLElement | null>, on: unknown): number {
  const [h, set] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      set(0);
      return;
    }
    const o = new ResizeObserver(() => set(el.offsetHeight));
    o.observe(el);
    return () => o.disconnect();
  }, [ref, on]);
  return h;
}

const never = () => () => {};
/** False on the server and during the first paint, so local dates never disagree with the server's. */
export const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
