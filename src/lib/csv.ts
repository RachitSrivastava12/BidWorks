import Papa from "papaparse";

/** RFC 4180 CSV with formula-injection protection for spreadsheet consumers. */
export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const safe = rows.map((r) =>
    Object.fromEntries(
      cols.map((c) => {
        const v = r[c];
        let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
        if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
        return [c, s];
      }),
    ),
  );
  return Papa.unparse({ fields: cols, data: safe.map((r) => cols.map((c) => r[c])) });
}

export function parseCsv(text: string): {
  headers: string[];
  rows: Record<string, string>[];
  errors: string[];
} {
  const result = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return {
    headers: result.meta.fields ?? [],
    rows: result.data,
    errors: result.errors.map((e) => `Row ${(e.row ?? 0) + 2}: ${e.message}`),
  };
}
