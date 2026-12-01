/** Spreadsheet apps execute cells that start with = + - @ (CSV injection). Neutralise those, then quote safely. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function toCsv(columns: { key: string; label: string }[], rows: Record<string, unknown>[]): string {
  return [columns.map((c) => cell(c.label)).join(','), ...rows.map((r) => columns.map((c) => cell(r[c.key])).join(','))].join('\r\n') + '\r\n';
}
export function csvResponse(filename: string, columns: { key: string; label: string }[], rows: Record<string, unknown>[]): Response {
  return new Response('\ufeff' + toCsv(columns, rows), {      // BOM so Excel on phones/PCs reads UTF-8
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename.replace(/[^\w.-]/g, '_')}"`, 'Cache-Control': 'no-store' },
  });
}
