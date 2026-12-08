import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canAdminSiteExpense, canViewSiteExpense, siteExpenseScope } from "@/lib/permissions";
import { canSeeExpense } from "@/lib/site-expense-calc";
import {
  deleteExpenseObject,
  getExpenseViewUrl,
  isUsingLocalDevFallback,
  readLocalExpenseFile,
} from "@/lib/site-expense-storage";

/** Auth-checked view of a bill / proof: signed B2 redirect, or the raw file in local dev. Supervisors can only open their own entries' files. */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/site-expense/files/[id]">) {
  const user = await requireUser();
  if (!canViewSiteExpense(user)) return NextResponse.json({ error: "No access." }, { status: 403 });

  const { id } = await params;
  const file = await db.expenseFile.findUnique({
    where: { id },
    select: { storageKey: true, mimeType: true, expense: { select: { deletedAt: true, createdByUserId: true } } },
  });
  if (
    !file ||
    file.expense.deletedAt ||
    !canSeeExpense(siteExpenseScope(user), user.id, file.expense.createdByUserId)
  ) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  if (isUsingLocalDevFallback()) {
    try {
      const buffer = await readLocalExpenseFile(file.storageKey);
      return new NextResponse(new Uint8Array(buffer), {
        headers: { "Content-Type": file.mimeType, "Cache-Control": "private, no-store" },
      });
    } catch {
      return NextResponse.json({ error: "File missing from local dev storage." }, { status: 404 });
    }
  }
  return NextResponse.redirect(await getExpenseViewUrl(file.storageKey));
}

/** Admin removes a PAYMENT PROOF (a wrong upload). Bill photos are the evidence for the spend and are never removable. */
export async function DELETE(_request: NextRequest, { params }: RouteContext<"/api/site-expense/files/[id]">) {
  const user = await requireUser();
  if (!canAdminSiteExpense(user)) return NextResponse.json({ error: "Only an Admin can remove a file." }, { status: 403 });

  const { id } = await params;
  const file = await db.expenseFile.findUnique({
    where: { id },
    select: {
      id: true,
      kind: true,
      storageKey: true,
      fileName: true,
      expense: { select: { particulars: true, site: { select: { name: true } } } },
    },
  });
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });
  if (file.kind !== "PROOF") {
    return NextResponse.json({ error: "Bill photos can't be removed." }, { status: 400 });
  }

  await db.$transaction(async (tx) => {
    await tx.expenseFile.delete({ where: { id } });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "ExpenseFile",
      entityId: id,
      action: "DELETE",
      oldValue: { kind: file.kind, fileName: file.fileName },
      reference: `Payment proof on ${file.expense.particulars} at "${file.expense.site.name}"`,
    });
  });
  await deleteExpenseObject(file.storageKey).catch((err) => {
    console.error("Failed to delete proof object (DB row already removed):", err);
  });

  revalidatePath("/site-expense", "layout");
  return NextResponse.json({ success: true });
}
