import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { db, ensureDbAwake } from "@/lib/db";
import { canViewGroup } from "@/lib/attendance/access";
import type { AttGroup } from "@/lib/attendance/groups";
import { getLiveRows, getRoute } from "@/lib/attendance/live-data";

/** Admin, and Management for the company side only. No `dayId`: everyone tracked right now. With `dayId`: that day's route. Locations are the most sensitive data here, so never a supervisor. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const group: AttGroup = request.nextUrl.searchParams.get("group") === "COMPANY" ? "COMPANY" : "SITE";
  if (!canViewGroup(user, group)) return NextResponse.json({ ok: false }, { status: 403 });

  await ensureDbAwake();
  const dayId = request.nextUrl.searchParams.get("dayId");
  // The day itself decides which side it is on, never the address: Management must not reach a supervisor's route.
  if (dayId && !canViewGroup(user, "SITE") && !(await db.attDay.findFirst({ where: { id: dayId, group }, select: { id: true } }))) return NextResponse.json({ ok: false }, { status: 403 });
  if (dayId) return NextResponse.json({ ok: true, route: await getRoute(dayId) });
  return NextResponse.json({ ok: true, rows: await getLiveRows({ includeTest: request.nextUrl.searchParams.get("test") === "1", group }) });
}
