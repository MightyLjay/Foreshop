import type { Side } from "@/engine";
import type { Thought } from "./walk";

/**
 * Labels drawn as ordinary page elements but placed by the 3D scene. React creates them once and
 * the render loop moves them, so following a person never causes a re-render.
 */
export const BUBBLES = 5;
export const overlay: {
  tags: Record<Side, HTMLElement | null>;
  bubbles: Record<Side, (HTMLElement | null)[]>;
} = { tags: { today: null, change: null }, bubbles: { today: [], change: [] } };

/** Where the chosen person stands right now, measured from the middle of their shop. */
export interface Standing {
  id: number;
  x: number;
  z: number;
}
export const chosen: Record<Side, Standing | null> = { today: null, change: null };

export const thoughts: Record<Side, { current: Thought[] }> = { today: { current: [] }, change: { current: [] } };
