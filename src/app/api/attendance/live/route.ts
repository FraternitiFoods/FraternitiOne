import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { ensureDbAwake } from "@/lib/db";
import { canAdminAttendance } from "@/lib/attendance/access";
import { getLiveRows, getRoute } from "@/lib/attendance/live-data";

/** Admin only. No `dayId`: everyone tracked right now. With `dayId`: that day's route. Locations are the most sensitive data here, so never a supervisor. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  if (!canAdminAttendance(user)) return NextResponse.json({ ok: false }, { status: 403 });

  await ensureDbAwake();
  const dayId = request.nextUrl.searchParams.get("dayId");
  if (dayId) return NextResponse.json({ ok: true, route: await getRoute(dayId) });
  return NextResponse.json({ ok: true, rows: await getLiveRows({ includeTest: request.nextUrl.searchParams.get("test") === "1" }) });
}
