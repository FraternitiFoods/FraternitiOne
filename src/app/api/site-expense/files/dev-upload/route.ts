import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { canManageSiteExpenseAccounts, canSubmitSiteExpense } from "@/lib/permissions";
import {
  BILL_KEY_PATTERN,
  LETTER_KEY_PATTERN,
  MAX_EXPENSE_FILE_BYTES,
  PROOF_KEY_PATTERN,
  billKeyBelongsTo,
  letterKeyBelongsTo,
} from "@/lib/site-expense-files-rules";
import { isUsingLocalDevFallback, writeLocalExpenseFile } from "@/lib/site-expense-storage";

/**
 * Dev-only stand-in for a presigned B2 PUT when no B2 credentials are set
 * (same idea as /api/tracker/evidence/dev-upload). 404 when B2 is configured
 * or in production.
 */
export async function PUT(request: NextRequest) {
  if (!isUsingLocalDevFallback()) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const user = await requireUser();
  const key = request.nextUrl.searchParams.get("key");
  if (!key) return NextResponse.json({ error: "Missing key." }, { status: 400 });

  const isBill = BILL_KEY_PATTERN.test(key);
  const isProof = PROOF_KEY_PATTERN.test(key);
  const isLetter = LETTER_KEY_PATTERN.test(key);
  if (!isBill && !isProof && !isLetter) return NextResponse.json({ error: "Bad key." }, { status: 400 });
  if (isBill && !(canSubmitSiteExpense(user) && billKeyBelongsTo(key, user.id))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }
  if (isLetter && !(canManageSiteExpenseAccounts(user) && letterKeyBelongsTo(key, user.id))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }
  if (isProof && !canManageSiteExpenseAccounts(user)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_EXPENSE_FILE_BYTES) {
    return NextResponse.json({ error: "File is empty or too large." }, { status: 400 });
  }
  await writeLocalExpenseFile(key, Buffer.from(bytes));
  return new NextResponse(null, { status: 200 });
}
