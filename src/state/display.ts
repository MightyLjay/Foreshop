import { create } from "zustand";

/** How the street is shown: as a 3D street, or from above as a floor plan. */
interface Display {
  /** The visitor's own choice. Null until they make one. */
  chosen: "3d" | "plan" | null;
  choose: (how: "3d" | "plan") => void;
  /** Whether this browser can draw 3D at all. Unknown until it has been tried. */
  can3d: boolean | null;
  /** The 3D street was tried and stopped working. */
  broken: boolean;
  /** The 3D street has been drawn, so showing it takes no waiting. */
  ready: boolean;
  set: (d: Partial<Pick<Display, "can3d" | "broken" | "ready">>) => void;
}

const KEY = "foreshop-view";
const stored = () => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "3d" || v === "plan" ? v : null;
  } catch {
    return null;
  }
};

export const useDisplay = create<Display>((set) => ({
  chosen: null,
  can3d: null,
  broken: false,
  ready: false,
  choose: (chosen) => {
    try {
      localStorage.setItem(KEY, chosen);
    } catch {
      /* Private windows may refuse. The choice then lasts until the page closes. */
    }
    set({ chosen });
  },
  set: (d) => set(d),
}));

/** Tries the graphics chip once, and reads an earlier choice. Runs in the browser only. */
export function detectDisplay() {
  if (useDisplay.getState().can3d !== null) return;
  let can3d = false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    can3d = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    /* Some browsers throw instead of returning nothing. */
  }
  // Someone who asked their phone to save data should not be sent 3 MB without choosing it.
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  useDisplay.setState({ can3d, chosen: stored() ?? (saving ? "plan" : null) });
}

/** True when the floor plan should be on screen instead of the 3D street. */
export const showsPlan = (d: Pick<Display, "chosen" | "can3d" | "broken">) =>
  d.can3d === false || d.broken || d.chosen === "plan";
