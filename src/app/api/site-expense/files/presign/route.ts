import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z, ZodError } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canManageSiteExpenseAccounts, canSubmitSiteExpense, siteExpenseScope } from "@/lib/permissions";
import { canSeeExpense } from "@/lib/site-expense-calc";
import { MAX_PROOF_FILES, extensionForMime, validateExpenseFile } from "@/lib/site-expense-files-rules";
import { buildBillKey, buildLetterKey, buildProofKey, getExpenseUploadUrl } from "@/lib/site-expense-storage";

const PresignSchema = z.object({
  kind: z.enum(["BILL", "PROOF", "LETTER"]),
  /** Required for PROOF: the expense the proof will be attached to. */
  expenseId: z.string().min(1).optional(),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  size: z.number().int().positive(),
});

/**
 * Step 1 of a direct-to-storage upload (same shape as Site Tracker evidence):
 * check who/what/size, hand back a presigned PUT target. No DB write; a BILL is
 * attached when the form is submitted, a PROOF by /confirm.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();

  let input: z.infer<typeof PresignSchema>;
  try {
    input = PresignSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof ZodError) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Bills are filled by supervisors; payment proof and contract letters are Accounts' job.
  const allowed = input.kind === "BILL" ? canSubmitSiteExpense(user) : canManageSiteExpenseAccounts(user);
  if (!allowed) return NextResponse.json({ error: "You don't have permission to upload this." }, { status: 403 });

  const validation = validateExpenseFile({ kind: input.kind, mimeType: input.mimeType, sizeBytes: input.size });
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });

  let storageKey: string;
  const extension = extensionForMime(input.mimeType);
  if (input.kind === "BILL") {
    storageKey = buildBillKey({ userId: user.id, extension });
  } else if (input.kind === "LETTER") {
    storageKey = buildLetterKey({ userId: user.id, extension });
  } else {
    if (!input.expenseId) return NextResponse.json({ error: "expenseId is required for proof." }, { status: 400 });
    const expense = await db.expense.findFirst({
      where: { id: input.expenseId, deletedAt: null },
      select: { createdByUserId: true, _count: { select: { files: { where: { kind: "PROOF" } } } } },
    });
    if (!expense || !canSeeExpense(siteExpenseScope(user), user.id, expense.createdByUserId)) {
      return NextResponse.json({ error: "Expense not found." }, { status: 404 });
    }
    if (expense._count.files >= MAX_PROOF_FILES) {
      return NextResponse.json({ error: `At most ${MAX_PROOF_FILES} proof files per expense.` }, { status: 400 });
    }
    storageKey = buildProofKey({ expenseId: input.expenseId, extension });
  }

  try {
    const { uploadUrl, devLocal } = await getExpenseUploadUrl({ key: storageKey, contentType: input.mimeType });
    return NextResponse.json({ uploadUrl, storageKey, devLocal });
  } catch (err) {
    console.error("Site Expense presign error:", err);
    return NextResponse.json(
      { error: "File storage is not configured. Ask an Admin to set up B2 credentials." },
      { status: 500 }
    );
  }
}
