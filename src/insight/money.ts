/** Amounts people can read at a glance: no cents above 100, always a real minus sign. */
export function money(n: number, currency = "$", sign = false): string {
  const size = Math.abs(n);
  const text =
    size >= 100
      ? Math.round(size).toLocaleString("en-US")
      : size >= 20
        ? String(Math.round(size))
        : size.toFixed(2).replace(/\.00$/, "");
  const zero = text === "0";
  return `${n < 0 && !zero ? "−" : sign && !zero ? "+" : ""}${currency}${text}`;
}

/** A price as it stands on the board. Cents are never rounded away, so $26.40 and $26 stay apart. */
export const price = (n: number, currency = "$") =>
  `${currency}${(Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Rounded the way a person would say it, so a guess does not look like an exact answer. */
export function about(n: number): number {
  const size = Math.abs(n);
  const step = size >= 1000 ? 50 : size >= 200 ? 10 : size >= 40 ? 5 : 1;
  return Math.round(n / step) * step;
}
