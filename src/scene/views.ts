import type { Side } from "@/engine";

/** A camera view, described by what it must fit in the part of the screen that panels leave free. */
export interface View {
  target: [number, number, number];
  /** Metres of shop front that must fit across. */
  span: number;
  /** Metres that must fit from top to bottom, for views that share the screen with a headline. */
  tall?: number;
  /** Radians round to the right and up. */
  turn?: number;
  lift?: number;
  seconds?: number;
  /** Changes when the same view is asked for again. */
  asked?: number;
}
/** Screen edges covered by panels, in pixels. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Green is the shop as it is today, blue is the one with the change. */
export const PAINT: Record<Side, string> = { today: "#1d4a3c", change: "#1f3fae" };

/** Metres between each shop and the middle of the street. */
export const GAP = 0.35;
export const shopX = (width: number, side: Side) => (side === "today" ? -1 : 1) * (width / 2 + GAP);

/** Splits a question into at most three lines of similar length, so it can be painted large. */
export function paintLines(text: string): string[] {
  const words = text.trim().split(/\s+/);
  const rows = Math.min(3, words.length, Math.ceil(text.length / 16));
  const goal = text.length / rows;
  const lines: string[] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last === undefined || (last.length + w.length / 2 > goal && lines.length < rows)) lines.push(w);
    else lines[lines.length - 1] = `${last} ${w}`;
  }
  return lines;
}
