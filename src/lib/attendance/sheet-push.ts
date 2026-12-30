import "server-only";

import { getDaysBetween, getDaysFor, getMonthGrid } from "./admin-data";
import { clock12, niceDate } from "./format";
import type { AttGroup } from "./groups";
import { istDateKey } from "./rules";
import { buildSheetPayload, monthKeysFor, pushToSheet } from "./sheet-sync";

/**
 * Copies today, this month and last month into the Google Sheet. Sending both whole months (not only the last days) means a
 * day the sheet missed, for example while the script was off, is filled in by the next push.
 */
export async function pushAttendanceSheet(now: Date = new Date(), group: AttGroup = "SITE"): Promise<{ todayRows: number; monthRows: number; archiveRows: number }> {
  const todayKey = istDateKey(now);
  const months = monthKeysFor(todayKey);
  const [{ rows, notYet, onLeave }, recentRows, grids] = await Promise.all([
    getDaysFor(todayKey, undefined, { group }),
    getDaysBetween(`${months[months.length - 1]}-01`, todayKey, group),
    Promise.all(months.map((m) => getMonthGrid(m, todayKey, undefined, { group }))),
  ]);
  const payload = buildSheetPayload({ group, rows, onLeave, recentRows, notYet, grids, asOf: `${niceDate(todayKey)}, ${clock12(now)}` });
  await pushToSheet(payload, group);
  return { todayRows: payload.today.length, monthRows: payload.months.length, archiveRows: payload.archive.length };
}
