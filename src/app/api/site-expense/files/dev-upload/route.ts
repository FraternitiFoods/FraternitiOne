import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireSiteExpenseActor } from "@/lib/site-expense/access";
import { FILE_KEY_PATTERN, MAX_FILE_BYTES } from "@/lib/site-expense/files-rules";
import { isLocalFallback, writeLocal } from "@/lib/site-expense/storage";

/** Dev-only stand-in for a presigned B2 PUT (only when B2 credentials are blank and not in production). */
export async function PUT(request: NextRequest) {
  if (!isLocalFallback()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    await requireSiteExpenseActor();
  } catch {
    return NextResponse.json({ error: "Permission nahi hai." }, { status: 403 });
  }
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!FILE_KEY_PATTERN.test(key)) return NextResponse.json({ error: "Bad key." }, { status: 400 });
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_FILE_BYTES) return NextResponse.json({ error: "File empty or too large." }, { status: 400 });
  await writeLocal(key, buf);
  return new NextResponse(null, { status: 200 });
}
