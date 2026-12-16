/**
 * Moves places on a line (0 to 1, in rising order) just far enough apart to leave `gap` between
 * neighbours. Crowded ones move equally to both sides, so a group stays centred where it was.
 */
export function spreadOut(places: number[], gap: number): number[] {
  const groups: { middle: number; n: number }[] = [];
  for (const p of places) {
    let group = { middle: p, n: 1 };
    for (
      let last = groups.at(-1);
      last && group.middle - last.middle < ((group.n + last.n) / 2) * gap - 1e-9;
      last = groups.at(-1)
    ) {
      groups.pop();
      group = { middle: (last.middle * last.n + group.middle * group.n) / (last.n + group.n), n: last.n + group.n };
    }
    groups.push(group);
  }
  return groups.flatMap(({ middle, n }) => {
    const half = ((n - 1) / 2) * gap,
      centre = Math.max(half, Math.min(1 - half, middle));
    return Array.from({ length: n }, (_, i) => centre - half + i * gap);
  });
}
