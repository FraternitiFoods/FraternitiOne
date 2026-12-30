import { NextResponse } from "next/server";
import { canAdminAttendance } from "@/lib/attendance/access";
import { getCurrentUser } from "@/lib/session";
import { getApkDownloadUrl, getApkVersion } from "@/lib/storage";

/** Redirects an Admin to a short-lived storage link for the DEMO APK. The page checks too, but this address can be opened on its own. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  if (!canAdminAttendance(user)) return NextResponse.json({ ok: false }, { status: 403 });
  if (!(await getApkVersion("demo"))) return NextResponse.json({ ok: false, message: "The demo app is not built yet." }, { status: 404 });
  return NextResponse.redirect(await getApkDownloadUrl("demo"), 302);
}
