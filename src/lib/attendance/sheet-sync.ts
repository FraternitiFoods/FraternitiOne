import type { DayRow, MonthGrid } from "./admin-data";

/**
 * One-way copy of attendance into a Google Sheet (docs/attendance-sheet-receiver.gs receives it).
 * Pure builders here; the only I/O is `pushToSheet`. Everything is plain strings: the receiving script
 * writes them as text, so nothing is ever evaluated as a formula. No mobile numbers, no photo links.
 */

export const TODAY_HEADERS = ["Supervisor", "Site", "Status", "Check-in", "Check-out", "Hours", "Late", "Flags", "Review"] as const;

export type NotYet = { id: string; name: string; sites: string[] };
export type SheetPayload = { today: string[][]; months: string[][]; asOf: string };

const STATUS_LABEL: Record<DayRow["status"], string> = {
  OPEN: "IN PROGRESS",
  COMPLETE: "COMPLETE",
  NO_CHECKOUT: "NO CHECK-OUT",
  MANUAL: "MANUAL",
};

const REVIEW_LABEL: Record<DayRow["reviewStatus"], string> = { PENDING: "To review", OK: "OK", REJECTED: "Rejected" };

const timeOf = (row: DayRow, type: "CHECK_IN" | "CHECK_OUT"): string => row.events.find((e) => e.type === type)?.time ?? "";

export function todayRows(rows: readonly DayRow[], notYet: readonly NotYet[]): string[][] {
  const checkedIn = rows.map((r) => [
    r.userName,
    r.siteName,
    STATUS_LABEL[r.status],
    timeOf(r, "CHECK_IN"),
    timeOf(r, "CHECK_OUT"),
    r.hoursWorked === null ? "" : String(Math.round(r.hoursWorked * 100) / 100),
    r.late ? "Yes" : "",
    r.flags.join(", "),
    REVIEW_LABEL[r.reviewStatus],
  ]);
  const missing = notYet.map((s) => [s.name, s.sites.join(", "), "NOT CHECKED IN", "", "", "", "", "", ""]);
  return [...checkedIn, ...missing];
}

/** Flat rows for the Data_Months tab: Month, Supervisor, Sites, day 1..31 (blank past month end), then the totals. */
export function monthRows(grids: readonly MonthGrid[]): string[][] {
  return grids.flatMap((g) =>
    g.rows.map((r) => [
      g.month,
      r.name,
      r.sites,
      ...Array.from({ length: 31 }, (_, i) => r.codes[i] ?? ""),
      String(r.totals.presentDays),
      String(r.totals.late),
      String(r.totals.absent),
      String(r.totals.toReview),
    ]),
  );
}

export function buildSheetPayload(params: { rows: readonly DayRow[]; notYet: readonly NotYet[]; grids: readonly MonthGrid[]; asOf: string }): SheetPayload {
  return { today: todayRows(params.rows, params.notYet), months: monthRows(params.grids), asOf: params.asOf };
}

/** Current month first, then the 3 before it. `todayKey` is an IST "YYYY-MM-DD". */
export function monthKeysFor(todayKey: string, back = 3): string[] {
  const [y, m] = todayKey.split("-").map(Number);
  return Array.from({ length: back + 1 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export function sheetSyncConfigured(): boolean {
  return Boolean(process.env.SHEET_WEBHOOK_URL && process.env.SHEET_WEBHOOK_SECRET);
}

/** POSTs the payload to the Apps Script web app. Throws if Google or the script says no. */
export async function pushToSheet(payload: SheetPayload): Promise<void> {
  const url = process.env.SHEET_WEBHOOK_URL;
  const secret = process.env.SHEET_WEBHOOK_SECRET;
  if (!url || !secret) throw new Error("SHEET_WEBHOOK_URL / SHEET_WEBHOOK_SECRET not configured");

  // Apps Script answers a POST with a redirect to the result; fetch follows it, the script has already run by then.
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" }, // text/plain avoids a CORS-style preflight on script.google.com
    body: JSON.stringify({ secret, ...payload }),
    redirect: "follow",
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  let ok = false;
  try {
    ok = (JSON.parse(text) as { ok?: boolean }).ok === true;
  } catch {
    // not JSON: probably a Google login/error page
  }
  if (!res.ok || !ok) throw new Error(`Sheet receiver rejected the push (HTTP ${res.status})`);
}
