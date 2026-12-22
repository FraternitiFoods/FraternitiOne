import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ensureDbAwake } from "@/lib/db";
import { getDaysFor, getMonthGrid, type MonthGrid } from "@/lib/attendance/admin-data";
import { istClock, istDateKey } from "@/lib/attendance/rules";
import { buildSheetPayload, monthKeysFor, pushToSheet, sheetSyncConfigured } from "@/lib/attendance/sheet-sync";

/**
 * Every ~10 minutes, called by .github/workflows/attendance-sheet.yml: copies today's attendance and the
 * last 4 months into the Google Sheet (one-way; the website stays the source of truth).
 * Same guard as /api/cron/attendance-gap: `Authorization: Bearer <CRON_SECRET>`; with no CRON_SECRET the route refuses to run.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });

  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  if (!sheetSyncConfigured()) return NextResponse.json({ error: "SHEET_WEBHOOK_URL / SHEET_WEBHOOK_SECRET are not configured." }, { status: 503 });

  await ensureDbAwake();
  const now = new Date();
  const todayKey = istDateKey(now);
  try {
    const { rows, notYet } = await getDaysFor(todayKey);
    const grids: MonthGrid[] = [];
    for (const month of monthKeysFor(todayKey)) grids.push(await getMonthGrid(month, todayKey));
    const payload = buildSheetPayload({ rows, notYet, grids, asOf: `${todayKey} ${istClock(now)}` });
    await pushToSheet(payload);
    return NextResponse.json({ ok: true, todayRows: payload.today.length, monthRows: payload.months.length });
  } catch (e) {
    console.error("[attendance] sheet sync failed", e);
    return NextResponse.json({ ok: false, error: "sheet sync failed" }, { status: 502 });
  }
}
