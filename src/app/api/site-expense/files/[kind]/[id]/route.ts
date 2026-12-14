import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireSiteExpenseActor } from "@/lib/site-expense/access";
import { isLocalFallback, readLocal, viewUrl } from "@/lib/site-expense/storage";

/** View a stored file (auth-checked). B2: redirect to a short-lived signed URL; local dev: stream it. */
export async function GET(_req: NextRequest, { params }: RouteContext<"/api/site-expense/files/[kind]/[id]">) {
  try {
    await requireSiteExpenseActor();
  } catch {
    return NextResponse.json({ error: "Permission nahi hai." }, { status: 403 });
  }
  const { kind, id } = await params;
  let file: { key: string; mimeType: string } | null = null;
  if (kind === "entry-proof") {
    const p = await db.siteExpProof.findUnique({ where: { id } });
    if (p) file = { key: p.storageKey, mimeType: p.mimeType };
  } else if (kind === "token-proof") {
    const p = await db.siteExpTokenProof.findUnique({ where: { id } });
    if (p) file = { key: p.storageKey, mimeType: p.mimeType };
  } else if (kind === "contract-letter") {
    const c = await db.siteExpContract.findUnique({ where: { id } });
    if (c?.letterKey) file = { key: c.letterKey, mimeType: c.letterKey.endsWith(".pdf") ? "application/pdf" : "image/jpeg" };
  }
  if (!file) return NextResponse.json({ error: "File nahi mili." }, { status: 404 });
  if (isLocalFallback()) {
    try {
      return new NextResponse(new Uint8Array(await readLocal(file.key)), { headers: { "Content-Type": file.mimeType } });
    } catch {
      return NextResponse.json({ error: "File local storage me nahi hai." }, { status: 404 });
    }
  }
  return NextResponse.redirect(await viewUrl(file.key));
}
