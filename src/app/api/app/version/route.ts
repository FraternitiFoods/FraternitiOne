import { NextResponse } from "next/server";
import { getApkVersion } from "@/lib/storage";

/** Newest published Android app version, for the "new version available" banner. Public: it only says a number. */
export async function GET() {
  const v = await getApkVersion();
  return NextResponse.json({ ok: !!v, versionCode: v?.versionCode ?? null, versionName: v?.versionName ?? null }, { headers: { "cache-control": "public, max-age=300" } });
}
