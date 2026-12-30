import type { Place } from "@/engine";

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

/** Green is the shop as it is today, blue is the one with the change, and ochre is the rival. */
export const PAINT: Record<Place, string> = { today: "#1d4a3c", change: "#1f3fae", rival: "#8a4b0f" };

/** Metres between each shop and the middle of the street. */
export const GAP = 0.35;
/** The rival stands on the far side of the changed shop, because it is what the change has to deal with. */
export const shopX = (width: number, side: Place) =>
  side === "today" ? -(width / 2 + GAP) : side === "change" ? width / 2 + GAP : width * 1.5 + GAP * 3;

/** How far the row of shops reaches along the street. Trees and cars step aside when they would hide any of it. */
export const row = { left: -9.4, right: 9.4 };
export const rowFor = (width: number, rival: boolean) => ({
  left: -(width + GAP + 0.65),
  right: rival ? width * 2 + GAP * 3 + 0.65 : width + GAP + 0.65,
});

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
