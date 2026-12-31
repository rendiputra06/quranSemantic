/**
 * Safe client-side export utilities with CSV formula injection mitigation.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

function triggerDownload(blob: Blob, filename: string) {
  const safeFilename = filename.replace(/[^\w.\-]/g, "_");
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeFilename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function exportResultsAsJson(filename: string, payload: unknown) {
  const content = JSON.stringify(payload, null, 2);
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  triggerDownload(blob, filename.endsWith(".json") ? filename : `${filename}.json`);
}

export function exportResultsAsCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
) {
  const lines = [
    headers.map(sanitizeCsvCell).join(","),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(",")),
  ];
  // UTF-8 BOM helps Excel display Arabic & Indonesian characters properly
  const blob = new Blob(["\uFEFF" + lines.join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  triggerDownload(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}

export function exportTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8"
) {
  const blob = new Blob([content], { type: mimeType });
  triggerDownload(blob, filename);
}

