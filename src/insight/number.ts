export function readNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const negative = /^\s*(\(.*\)|-.*|−.*)\s*$/.test(v) || /^\D*-\d/.test(v);
  let s = v.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  const comma = s.lastIndexOf(","),
    dot = s.lastIndexOf(".");
  // "1.234,50" and "4,50" use a decimal comma. "1,234.50" and "1,234" do not.
  if (comma > dot && (dot !== -1 || s.length - comma - 1 !== 3)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}
