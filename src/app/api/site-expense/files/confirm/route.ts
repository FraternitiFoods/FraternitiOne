import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z, ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canManageSiteExpenseAccounts, siteExpenseScope } from "@/lib/permissions";
import { canSeeExpense } from "@/lib/site-expense-calc";
import { MAX_PROOF_FILES, proofKeyBelongsTo, validateExpenseFile } from "@/lib/site-expense-files-rules";
import { verifyExpenseObject } from "@/lib/site-expense-storage";

const ConfirmSchema = z.object({
  expenseId: z.string().min(1),
  storageKey: z.string().min(1),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().min(1),
  size: z.number().int().positive(),
});

/** Step 3 for a payment PROOF: verify the object landed with the right size, then create the ExpenseFile row. */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (!canManageSiteExpenseAccounts(user)) {
    return NextResponse.json({ error: "You don't have permission to upload payment proof." }, { status: 403 });
  }

  let input: z.infer<typeof ConfirmSchema>;
  try {
    input = ConfirmSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof ZodError) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!proofKeyBelongsTo(input.storageKey, input.expenseId)) {
    return NextResponse.json({ error: "storageKey does not match this expense." }, { status: 400 });
  }
  const validation = validateExpenseFile({ kind: "PROOF", mimeType: input.mimeType, sizeBytes: input.size });
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });

  const expense = await db.expense.findFirst({
    where: { id: input.expenseId, deletedAt: null },
    select: { createdByUserId: true, particulars: true, site: { select: { name: true } } },
  });
  if (!expense || !canSeeExpense(siteExpenseScope(user), user.id, expense.createdByUserId)) {
    return NextResponse.json({ error: "Expense not found." }, { status: 404 });
  }

  if (!(await verifyExpenseObject({ key: input.storageKey, expectedSize: input.size }))) {
    return NextResponse.json(
      { error: "Could not verify the upload. The file may not have finished uploading. Try again." },
      { status: 400 }
    );
  }

  try {
    const file = await db.$transaction(async (tx) => {
      const count = await tx.expenseFile.count({ where: { expenseId: input.expenseId, kind: "PROOF" } });
      if (count >= MAX_PROOF_FILES) throw new Error("PROOF_LIMIT");
      const created = await tx.expenseFile.create({
        data: {
          expenseId: input.expenseId,
          kind: "PROOF",
          storageKey: input.storageKey,
          fileName: input.fileName,
          mimeType: input.mimeType,
          sizeBytes: input.size,
          uploadedById: user.id,
        },
        select: { id: true, fileName: true, mimeType: true },
      });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseFile",
        entityId: created.id,
        action: "CREATE",
        newValue: { kind: "PROOF", fileName: input.fileName, mimeType: input.mimeType, sizeBytes: input.size },
        reference: `Payment proof on ${expense.particulars} at "${expense.site.name}"`,
      });
      return created;
    });
    revalidatePath("/site-expense", "layout");
    return NextResponse.json({ file });
  } catch (err) {
    if (err instanceof Error && err.message === "PROOF_LIMIT") {
      return NextResponse.json({ error: `At most ${MAX_PROOF_FILES} proof files per expense.` }, { status: 400 });
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "That file is already attached." }, { status: 400 });
    }
    throw err;
  }
}
