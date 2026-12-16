"use client";
import { useMemo, useState } from "react";
import {
  guessColumns,
  headerRow,
  parseCsv,
  readSales,
  ROLES,
  type Columns,
  type Reading,
  type Role,
  type Table,
} from "@/insight/sales";
import { Choice } from "./fields";

const NAMES: Record<Role, string> = {
  date: "Date",
  time: "Time",
  product: "Product",
  price: "Price of one",
  total: "Line total",
  quantity: "Quantity",
  ticket: "Receipt number",
};
const MAX = 20 * 1024 * 1024;

async function readFile(file: File): Promise<Table> {
  if (file.size > MAX)
    throw new Error("That file is over 20 MB. Export a shorter period, such as the last six months.");
  if (/\.xls$/i.test(file.name))
    throw new Error("This is the old Excel format. Save it as .xlsx or .csv and choose it again.");
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)) as Table;
  }
  return parseCsv(await file.text());
}

/** Reads a till export on this device. The file itself is never sent anywhere. */
export function Import({ onUse, onClose }: { onUse: (r: Reading) => void; onClose: () => void }) {
  const [table, setTable] = useState<{ rows: Table; head: number; name: string } | null>(null);
  const [columns, setColumns] = useState<Columns>({});
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const result = useMemo(() => (table ? readSales(table.rows, columns, table.head) : null), [table, columns]);
  const good = result && !("problem" in result) ? result : null;

  const take = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setTable(null);
    try {
      const rows = await readFile(file);
      if (rows.length < 2) throw new Error("That file has no rows to read.");
      const head = headerRow(rows);
      setColumns(guessColumns(rows, head));
      setTable({ rows, head, name: file.name });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That file could not be read. Try saving it as .csv.");
    }
  };
  const header = table ? (table.rows[table.head] ?? []).map((c, i) => String(c ?? "").trim() || `Column ${i + 1}`) : [];
  const options = [[-1, "Not in this file"], ...header.map((h, i) => [i, h.slice(0, 40)] as const)] as const;
  const day = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });

  return (
    <div className="import">
      <label
        className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <b>{table ? table.name : "Choose a sales file"}</b>
        <span className="note">
          {table
            ? "Choose a different file"
            : "An Excel or CSV export from your till, with a date and a product on each row. It stays on this device."}
        </span>
      </label>
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      {table && (
        <>
          <h3>Check the columns</h3>
          <div className="pairs">
            {ROLES.map((r) => (
              <Choice
                key={r}
                label={NAMES[r]}
                value={columns[r] ?? -1}
                options={options}
                onChange={(v) =>
                  setColumns((c) => {
                    const n = { ...c };
                    if (v < 0) delete n[r];
                    else n[r] = v;
                    return n;
                  })
                }
              />
            ))}
          </div>
          <p className={`note ${result && "problem" in result ? "bad" : ""}`} role="status">
            {result && "problem" in result
              ? result.problem
              : good && (
                  <>
                    Read {good.sales.length.toLocaleString("en-US")} items sold on {good.days} days, from{" "}
                    {day(good.from)} to {day(good.to)}.
                    {good.skipped > 0 &&
                      ` Left out ${good.skipped === 1 ? "one row that was a refund, a total" : `${good.skipped.toLocaleString("en-US")} rows that were refunds, totals`} or unreadable.`}
                    {good.days < 28 && " That is under four weeks, so treat predictions as rough."}
                    {!good.hasTime && " There are no times, so the busy hours are a guess."}
                    {!good.hasPrice && " There are no prices, so you will need to fill them in."}
                    {good.totals &&
                      " Each row is a whole day of one product, so the number of customers is worked out from how many items people usually buy."}
                    {!good.hasTicket &&
                      !good.totals &&
                      " There are no receipt numbers, so each row counts as one customer."}
                  </>
                )}
          </p>
        </>
      )}
      <div className="actions">
        <button className="btn solid" disabled={!good} onClick={() => good && onUse(good)}>
          Use these sales
        </button>
        <button className="btn plain" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
