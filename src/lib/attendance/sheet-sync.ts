import type { DayRow, MonthGrid, NotYet } from "./admin-data";
import { BREAKUP_HEADERS, breakupParts, breakupText, hhmm } from "./breakup";
import { dayNotes, dayStatus } from "./format";
import type { AttGroup } from "./groups";

/**
 * One-way copy of attendance into a Google Sheet (docs/attendance-sheet-receiver.gs receives it).
 * Pure builders here; the only I/O is `pushToSheet`. Everything is plain strings: the receiving script
 * writes them as text, so nothing is ever evaluated as a formula. No mobile numbers, no photo links.
 */

export const TODAY_HEADERS = ["Supervisor", "Site", "In", "Out", "Hours", "Status", "Notes", ...BREAKUP_HEADERS, "Where"] as const;

/** `archive` rows are the permanent record: the receiver only appends them, and updates one only inside a short correction window. */
export type SheetPayload = { today: string[][]; months: string[][]; archive: string[][]; asOf: string };

/** The shared columns of a checked-in day: Supervisor .. Where (Today tab as is, All Records tab after the date). */
const dayCells = (r: DayRow, group: AttGroup): string[] => [r.userName, r.siteName, r.inClock, r.outClock, r.workedText, dayStatus(r, group), dayNotes(r, group), ...(r.breakup ? [...breakupParts([r.breakup]).map(hhmm), breakupText(r.breakup)] : NO_BREAKUP)];
const NO_BREAKUP = ["", "", "", "", ""];

/** All Records rows: Date first, then the same cells as Today. Only supervisors who have a day record (no "not come"). */
export function archiveRows(rows: readonly DayRow[], group: AttGroup = "SITE"): string[][] {
  return rows.map((r) => [r.dateKey, ...dayCells(r, group)]);
}

export function todayRows(rows: readonly DayRow[], notYet: readonly NotYet[], group: AttGroup = "SITE", onLeave: readonly (NotYet & { leave: string })[] = []): string[][] {
  return [...rows.map((r) => dayCells(r, group)), ...onLeave.map((s) => [s.name, s.sites.join(", "), "", "", "", "On leave", s.leave, ...NO_BREAKUP]), ...notYet.map((s) => [s.name, s.sites.join(", "), "", "", "", "Not come", "", ...NO_BREAKUP])];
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

/** `rows` = today's day records (Today tab); `recentRows` = day records of last month and this month (All Records tab). */
export function buildSheetPayload(params: { rows: readonly DayRow[]; recentRows: readonly DayRow[]; notYet: readonly NotYet[]; grids: readonly MonthGrid[]; asOf: string; group?: AttGroup; onLeave?: readonly (NotYet & { leave: string })[] }): SheetPayload {
  return { today: todayRows(params.rows, params.notYet, params.group, params.onLeave), months: monthRows(params.grids), archive: archiveRows(params.recentRows, params.group), asOf: params.asOf };
}

/** Current month first, then the one before it (the receiver freezes anything older). `todayKey` is an IST "YYYY-MM-DD". */
export function monthKeysFor(todayKey: string, back = 1): string[] {
  const [y, m] = todayKey.split("-").map(Number);
  return Array.from({ length: back + 1 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/** Each group has its own Google Sheet (its own copy of the script), so a wrong setting can never write one group into the other's record. */
const receiver = (group: AttGroup) =>
  group === "COMPANY"
    ? { url: process.env.COMPANY_SHEET_WEBHOOK_URL, secret: process.env.COMPANY_SHEET_WEBHOOK_SECRET }
    : { url: process.env.SHEET_WEBHOOK_URL, secret: process.env.SHEET_WEBHOOK_SECRET };

export function sheetSyncConfigured(group: AttGroup = "SITE"): boolean {
  const { url, secret } = receiver(group);
  return Boolean(url && secret);
}

/** POSTs the payload to the Apps Script web app. Throws if Google or the script says no. */
export async function pushToSheet(payload: SheetPayload, group: AttGroup = "SITE"): Promise<void> {
  const { url, secret } = receiver(group);
  if (!url || !secret) throw new Error(`${group === "COMPANY" ? "COMPANY_" : ""}SHEET_WEBHOOK_URL / SECRET not configured`);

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
