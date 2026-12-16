"use client";
import { useId, useState } from "react";
import { readNumber } from "@/insight/number";

/** A number box that lets people clear it and type freely, and only reports real numbers. */
export function Num({
  value,
  onChange,
  label,
  min = 0,
  max = 1e9,
  step,
  prefix,
  hide = false,
  blank,
  whole = false,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  prefix?: string;
  hide?: boolean;
  blank?: string;
  whole?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === null ? "" : String(value));
  const typed = readNumber(shown);
  const bad = shown === "" ? blank === undefined : typed === null || typed < min || typed > max;
  return (
    <span className="fieldset">
      <label htmlFor={id} className={hide ? "sr" : ""}>
        {label}
      </label>
      <span className="boxed">
        {prefix && <i aria-hidden="true">{prefix}</i>}
        <input
          id={id}
          className="num"
          inputMode="decimal"
          value={shown}
          placeholder={blank}
          aria-invalid={bad}
          step={step}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d.,]/g, "");
            setText(t);
            if (t === "") {
              if (blank !== undefined) onChange(null);
              return;
            }
            // "1,250.50" and "1.250,50" are the same amount, and "4,5" is four and a half.
            const n = readNumber(t);
            if (n !== null && n >= min && n <= max) onChange(whole ? Math.round(n) : n);
          }}
          onBlur={() => setText(null)}
        />
      </span>
    </span>
  );
}

export function Choice<T extends string | number>({
  value,
  onChange,
  label,
  options,
  hide = false,
}: {
  value: T;
  onChange: (v: T) => void;
  label: string;
  options: readonly (readonly [T, string])[];
  hide?: boolean;
}) {
  const id = useId();
  return (
    <span className="fieldset">
      <label htmlFor={id} className={hide ? "sr" : ""}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange((typeof value === "number" ? +e.target.value : e.target.value) as T)}
      >
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </span>
  );
}
