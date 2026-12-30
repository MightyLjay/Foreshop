import type { Place } from "@/engine";
import type { Thought } from "./walk";

/**
 * Labels drawn as ordinary page elements but placed by the 3D scene. React creates them once and
 * the render loop moves them, so following a person never causes a re-render.
 */
export const BUBBLES = 5;
export const overlay: {
  tags: Record<Place, HTMLElement | null>;
  bubbles: Record<Place, (HTMLElement | null)[]>;
} = { tags: { today: null, change: null, rival: null }, bubbles: { today: [], change: [], rival: [] } };

/** Where the chosen person stands right now, measured from the middle of their shop. */
export interface Standing {
  id: number;
  x: number;
  z: number;
}
export const chosen: Record<Place, Standing | null> = { today: null, change: null, rival: null };

export const thoughts: Record<Place, { current: Thought[] }> = {
  today: { current: [] },
  change: { current: [] },
  rival: { current: [] },
};
