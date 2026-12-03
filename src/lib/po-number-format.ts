/**
 * PO number format (sheet PurchaseOrder.js poConfirm): `FF/PO/<FY>/<NNNN>`,
 * e.g. FF/PO/26-27/0001. FY runs April..March in India time and the serial
 * restarts at 0001 each financial year. Pure functions (no DB) so they are
 * unit-tested; the DB-backed `nextPoSerial` lives in po-number.ts.
 */

const SERIAL_DIGITS = 4;
const DEFAULT_PREFIX = "FF/PO";

/** "26-27" for any date from 1 Apr 2026 to 31 Mar 2027, in Asia/Kolkata. */
export function financialYearOf(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric" }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const start = month >= 4 ? year : year - 1;
  const yy = (n: number) => String(n % 100).padStart(2, "0");
  return `${yy(start)}-${yy(start + 1)}`;
}

/**
 * The stored prefix before 2026-12-02 was the dash form "FF-PO" (old
 * `<prefix>-<YYYY>-<NNNN>` format). The FY format uses slashes, so that one
 * legacy default is mapped to "FF/PO"; any other prefix an Admin typed is kept.
 */
export function normalizePoPrefix(prefix: string | null | undefined): string {
  const p = (prefix ?? "").trim();
  if (!p || p === "FF-PO") return DEFAULT_PREFIX;
  return p;
}

export function formatPoNumber(prefix: string, fy: string, serial: number): string {
  return `${prefix}/${fy}/${String(serial).padStart(SERIAL_DIGITS, "0")}`;
}

/** The serial of a PO number of this prefix + FY, or null (other prefix/FY, legacy format, or a non-numeric tail). */
export function parsePoSerial(poNumber: string, prefix: string, fy: string): number | null {
  const start = `${prefix}/${fy}/`;
  if (!poNumber.startsWith(start)) return null;
  const tail = poNumber.slice(start.length);
  return /^\d+$/.test(tail) ? Number(tail) : null;
}
