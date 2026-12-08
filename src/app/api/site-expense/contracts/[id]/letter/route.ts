import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canViewSiteExpenseContracts } from "@/lib/permissions";
import { getExpenseViewUrl, isUsingLocalDevFallback, readLocalExpenseFile } from "@/lib/site-expense-storage";

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Auth-checked view of a contract's signed letter: a short-lived signed B2 link, or the raw file in local dev. */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/site-expense/contracts/[id]/letter">) {
  const user = await requireUser();
  if (!canViewSiteExpenseContracts(user)) return NextResponse.json({ error: "No access." }, { status: 403 });

  const { id } = await params;
  const contract = await db.contract.findUnique({ where: { id }, select: { signedLetterKey: true } });
  if (!contract?.signedLetterKey) return NextResponse.json({ error: "No signed letter for this contract." }, { status: 404 });

  if (isUsingLocalDevFallback()) {
    try {
      const buffer = await readLocalExpenseFile(contract.signedLetterKey);
      const ext = contract.signedLetterKey.split(".").pop() ?? "";
      return new NextResponse(new Uint8Array(buffer), {
        headers: { "Content-Type": MIME_BY_EXTENSION[ext] ?? "application/octet-stream", "Cache-Control": "private, no-store" },
      });
    } catch {
      return NextResponse.json({ error: "File missing from local dev storage." }, { status: 404 });
    }
  }
  return NextResponse.redirect(await getExpenseViewUrl(contract.signedLetterKey));
}
