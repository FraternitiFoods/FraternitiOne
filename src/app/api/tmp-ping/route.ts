import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * TEMPORARY (Live-tracking milestone M0): receives test points from the prototype APK so we can see whether location keeps
 * arriving after the app is swiped away. No DB, no session. Guarded by TMP_PING_TOKEN; refuses to run without it.
 * DELETE this file (and .local-uploads/tmp-ping.jsonl) when M0 is done.
 */
const FILE = path.join(process.cwd(), ".local-uploads", "tmp-ping.jsonl");

function authorised(request: NextRequest): boolean {
  const expected = process.env.TMP_PING_TOKEN;
  if (!expected) return false;
  const given = request.headers.get("x-ping-token") ?? "";
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export async function POST(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ ok: false }, { status: 401 });
  let body: { points?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const points = Array.isArray(body.points) ? body.points.slice(0, 100) : [];
  const receivedAt = new Date().toISOString();
  const lines = points.map((p) => JSON.stringify({ receivedAt, ...(typeof p === "object" && p ? p : {}) })).join("\n");
  if (lines) {
    await mkdir(path.dirname(FILE), { recursive: true });
    await appendFile(FILE, `${lines}\n`);
  }
  return NextResponse.json({ ok: true, stored: points.length });
}

/** Last 40 stored points, newest last. */
export async function GET(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const text = await readFile(FILE, "utf8").catch(() => "");
  return NextResponse.json({ ok: true, lines: text.trim().split("\n").filter(Boolean).slice(-40) });
}
