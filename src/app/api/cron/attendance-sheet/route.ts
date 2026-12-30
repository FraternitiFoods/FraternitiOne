import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ensureDbAwake } from "@/lib/db";
import { pushAttendanceSheet } from "@/lib/attendance/sheet-push";
import { sheetSyncConfigured } from "@/lib/attendance/sheet-sync";

/**
 * Manual "push to the sheet now" (.github/workflows/attendance-sheet.yml, Run workflow). The regular hourly push is done by
 * /api/cron/attendance-tick. One-way: the sheet's All Records / Data_Months tabs only ever grow
 * (docs/attendance-sheet-receiver.gs), so it keeps the record even if this database is lost.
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
  try {
    const now = new Date();
    const [site, company] = await Promise.all([pushAttendanceSheet(now), sheetSyncConfigured("COMPANY") ? pushAttendanceSheet(now, "COMPANY") : null]);
    return NextResponse.json({ ok: true, ...site, company });
  } catch (e) {
    console.error("[attendance] sheet sync failed", e);
    return NextResponse.json({ ok: false, error: "sheet sync failed" }, { status: 502 });
  }
}
