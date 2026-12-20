import { completeTable, type ServerPage } from "./tableQuery";

export type CsvValue = string | number | null | undefined;
export type CsvColumn<T> = { header: string; value: (row: T) => CsvValue };

export const CSV_DEFAULT_CAP = 1000;

const INJECTION_LEADERS = /^[=+\-@\t\r]/;
const NEEDS_QUOTING = /[",\r\n]/;

function escapeField(raw: CsvValue): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") return String(raw);
  let s = String(raw);
  if (INJECTION_LEADERS.test(s)) s = "'" + s;
  if (NEEDS_QUOTING.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const header = columns.map((c) => escapeField(c.header)).join(",");
  if (rows.length === 0) return header;
  const body = rows
    .map((r) => columns.map((c) => escapeField(c.value(r))).join(","))
    .join("\r\n");
  return header + "\r\n" + body;
}

export function isTruncated(rowCount: number, cap: number = CSV_DEFAULT_CAP): boolean {
  return rowCount >= cap;
}

export type ExportResult = { ok: true } | { ok: false; truncated: true; cap: number };

export function exportCsv<T>(
  filename: string,
  rows: T[],
  columns: CsvColumn<T>[],
  opts: { cap?: number; sourceCount?: number } = {},
): ExportResult {
  const cap = opts.cap ?? CSV_DEFAULT_CAP;
  const count = opts.sourceCount ?? rows.length;
  if (isTruncated(count, cap)) return { ok: false, truncated: true, cap };
  downloadCsv(filename, toCsv(rows, columns));
  return { ok: true };
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportCompleteCsv<Row extends { id: string }>(
  filename: string,
  columns: CsvColumn<Row>[],
  load: (offset: number, limit: number) => Promise<ServerPage<Row>>,
  expected: Pick<ServerPage<Row>, "total" | "revision">,
  current: () => boolean,
): Promise<void> {
  const rows = await completeTable(load, row => {
    if (!row || typeof row.id !== "string" || !row.id) throw new Error("Missing row identity");
    return row.id;
  }, current, expected);
  if (!current() || rows.length !== expected.total || !rows.length) throw new Error("Export cancelled");
  downloadCsv(filename, toCsv(rows, columns));
}
