import { NextResponse } from "next/server";
import { getApkDownloadUrl, getApkVersion } from "@/lib/storage";

/** Redirects to a short-lived storage link for the newest APK. Public on purpose: the app holds no secrets (it opens the normal login). */
export async function GET() {
  if (!(await getApkVersion())) return NextResponse.json({ ok: false, message: "App abhi available nahi hai." }, { status: 404 });
  return NextResponse.redirect(await getApkDownloadUrl(), 302);
}
