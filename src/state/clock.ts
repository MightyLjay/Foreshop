/**
 * The shared shop clock. It lives outside React because it changes every frame, and both shops
 * must read exactly the same time.
 */
export const clock = {
  time: 8 * 3600, rate: 60, playing: true, end: 24 * 3600,
  /** True while the day waits because someone is being talked to. */
  held: false,
  /** Goes up when the time jumps, so people appear where they belong instead of walking there. */
  cuts: 0,
};

/** Stops the day while a customer is being talked to, so they cannot walk out halfway through. */
export function hold() {
  if (clock.playing) { clock.playing = false; clock.held = true; }
}
/** Lets the day go on, but only if it was the conversation that stopped it. */
export function release() {
  if (clock.held) { clock.held = false; clock.playing = true; }
}
export function play(on: boolean) { clock.held = false; clock.playing = on; }

export function advance(seconds: number) {
  if (!clock.playing) return;
  clock.time = Math.min(clock.end, clock.time + seconds * clock.rate);
  if (clock.time >= clock.end) clock.playing = false;
}

export function clockLabel(time: number): string {
  const minutes = Math.floor(time / 60) % 1440;
  const h = Math.floor(minutes / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
