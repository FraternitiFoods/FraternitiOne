import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { db, ensureDbAwake } from "@/lib/db";
import { canViewGroup } from "@/lib/attendance/access";
import { viewAttendancePhoto } from "@/lib/attendance/photo-storage";

/** Admin, and Management for company employees only: opens an attendance selfie (the link is short-lived and the bucket stays private). Meant for a new tab. */
export async function GET(req: Request, ctx: { params: Promise<{ eventId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Login required", { status: 401 });
  if (!canViewGroup(user, "COMPANY")) return new NextResponse("Forbidden", { status: 403 });

  const { eventId } = await ctx.params;
  await ensureDbAwake();
  const event = await db.attEvent.findUnique({ where: { id: eventId }, select: { photoKey: true, thumbKey: true, day: { select: { group: true } } } });
  if (event && !canViewGroup(user, event.day.group)) return new NextResponse("Forbidden", { status: 403 });
  const wantThumb = new URL(req.url).searchParams.get("size") === "thumb";
  const key = (wantThumb ? event?.thumbKey : null) ?? event?.photoKey;
  if (!key) return new NextResponse("Photo not found (it may have been deleted after the retention period).", { status: 404 });

  const view = await viewAttendancePhoto(key);
  if ("url" in view) return NextResponse.redirect(view.url, { status: 302, headers: { "Cache-Control": "private, max-age=300" } });
  return new NextResponse(new Uint8Array(view.bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300" } });
}
