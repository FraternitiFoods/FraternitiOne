"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canDeleteSiteExpenseContract, canEditSiteExpenseContracts } from "@/lib/permissions";
import { dbDateToIso, isoToDbDate } from "@/lib/site-expense-calc";
import { nextContractCode } from "@/lib/site-expense-contract-calc";
import { parseContractForm } from "@/lib/site-expense-contract-input";
import { countTaggedExpenses } from "@/lib/site-expense-contract-data";
import { letterKeyBelongsTo, validateExpenseFile } from "@/lib/site-expense-files-rules";
import { deleteExpenseObject, verifyExpenseObject } from "@/lib/site-expense-storage";

export type ContractActionState = { error?: string; success?: boolean; id?: string } | undefined;

const NO_PERMISSION = "You don't have permission to do this.";

function refresh() {
  revalidatePath("/site-expense", "layout");
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

type Letter = { storageKey: string; fileName: string; mimeType: string; size: number };

/** A newly uploaded letter must be ours, of an allowed type, and really in storage with the size the browser reported. */
async function checkLetter(letter: Letter, userId: string): Promise<string | null> {
  if (!letterKeyBelongsTo(letter.storageKey, userId)) return "The signed letter wasn't uploaded by you. Please add it again.";
  const rules = validateExpenseFile({ kind: "LETTER", mimeType: letter.mimeType, sizeBytes: letter.size });
  if (!rules.ok) return rules.error;
  if (!(await verifyExpenseObject({ key: letter.storageKey, expectedSize: letter.size }))) {
    return "The signed letter didn't finish uploading. Remove it and add it again.";
  }
  return null;
}

/**
 * Adds (contractId = null) or edits a contract (Accounts / Admin). The id
 * (C-001, C-002 ...) is allocated inside the transaction and the unique index
 * is the safety net: two people adding at once retry instead of clashing. The
 * site can't be changed after creation, because entries tagged to the contract
 * must stay on the contract's site.
 */
export async function saveContract(
  contractId: string | null,
  _prev: ContractActionState,
  formData: FormData
): Promise<ContractActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseContracts(user)) return { error: NO_PERMISSION };

  const parsed = parseContractForm(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  if (data.letter) {
    const problem = await checkLetter(data.letter, user.id);
    if (problem) return { error: problem };
  }

  if (contractId === null) {
    if (!data.siteId) return { error: "Choose a site." };
    const site = await db.site.findFirst({ where: { id: data.siteId, isActive: true }, select: { name: true } });
    if (!site) return { error: "Choose an active site." };

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const created = await db.$transaction(async (tx) => {
          const codes = (await tx.contract.findMany({ select: { code: true } })).map((c) => c.code);
          const code = nextContractCode(codes);
          const contract = await tx.contract.create({
            data: {
              code,
              date: isoToDbDate(data.date),
              siteId: data.siteId as string,
              contractorName: data.contractorName,
              scope: data.scope,
              agreedPrice: data.agreedPrice,
              signedLetterKey: data.letter?.storageKey ?? null,
              signedLetterName: data.letter?.fileName ?? null,
              enteredById: user.id,
            },
            select: { id: true, code: true },
          });
          await writeAuditEvent(tx, {
            actor: user,
            entityType: "Contract",
            entityId: contract.id,
            action: "CREATE",
            newValue: {
              code,
              date: data.date,
              siteId: data.siteId,
              contractorName: data.contractorName,
              agreedPrice: data.agreedPrice,
              hasLetter: !!data.letter,
            },
            reference: `${code} ${data.contractorName} at "${site.name}"`,
          });
          return contract;
        });
        refresh();
        return { success: true, id: created.id };
      } catch (err) {
        if (isUniqueViolation(err)) continue; // someone took that number a moment ago: take the next one
        throw err;
      }
    }
    return { error: "Couldn't allocate a contract number. Please try again." };
  }

  const existing = await db.contract.findUnique({
    where: { id: contractId },
    select: { code: true, date: true, contractorName: true, scope: true, agreedPrice: true, signedLetterKey: true, site: { select: { name: true } } },
  });
  if (!existing) return { error: "Contract not found." };

  const clearLetter = !data.letter && data.removeLetter;
  const letterFields = data.letter
    ? { signedLetterKey: data.letter.storageKey, signedLetterName: data.letter.fileName }
    : clearLetter
      ? { signedLetterKey: null, signedLetterName: null }
      : {};

  await db.$transaction(async (tx) => {
    await tx.contract.update({
      where: { id: contractId },
      data: {
        date: isoToDbDate(data.date),
        contractorName: data.contractorName,
        scope: data.scope,
        agreedPrice: data.agreedPrice,
        ...letterFields,
      },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Contract",
      entityId: contractId,
      action: "UPDATE",
      oldValue: {
        date: dbDateToIso(existing.date),
        contractorName: existing.contractorName,
        scope: existing.scope,
        agreedPrice: Number(existing.agreedPrice),
        hasLetter: !!existing.signedLetterKey,
      },
      newValue: {
        date: data.date,
        contractorName: data.contractorName,
        scope: data.scope,
        agreedPrice: data.agreedPrice,
        hasLetter: data.letter ? true : clearLetter ? false : !!existing.signedLetterKey,
      },
      reference: `${existing.code} at "${existing.site.name}"`,
    });
  });

  // The replaced / removed letter file is no longer referenced by anything.
  if (existing.signedLetterKey && (data.letter || clearLetter)) {
    await deleteExpenseObject(existing.signedLetterKey).catch((err) => {
      console.error("Failed to delete the old contract letter (DB already updated):", err);
    });
  }

  refresh();
  return { success: true, id: contractId };
}

/** Admin only, and only a contract with no entries tagged to it (so no payment history is cut loose). */
export async function deleteContract(contractId: string): Promise<{ error?: string; success?: boolean }> {
  const user = await requireUser();
  if (!canDeleteSiteExpenseContract(user)) return { error: NO_PERMISSION };

  const existing = await db.contract.findUnique({
    where: { id: contractId },
    select: { code: true, contractorName: true, agreedPrice: true, signedLetterKey: true, site: { select: { name: true } } },
  });
  if (!existing) return { success: true };

  const tagged = await countTaggedExpenses(contractId);
  if (tagged > 0) {
    return { error: `${tagged} ${tagged === 1 ? "entry is" : "entries are"} tagged to this contract. Untag ${tagged === 1 ? "it" : "them"} in the Entry Desk first.` };
  }

  await db.$transaction(async (tx) => {
    await tx.contract.delete({ where: { id: contractId } });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Contract",
      entityId: contractId,
      action: "DELETE",
      oldValue: { code: existing.code, contractorName: existing.contractorName, agreedPrice: Number(existing.agreedPrice) },
      reference: `${existing.code} ${existing.contractorName} at "${existing.site.name}"`,
    });
  });
  if (existing.signedLetterKey) {
    await deleteExpenseObject(existing.signedLetterKey).catch((err) => {
      console.error("Failed to delete the contract letter (DB row already removed):", err);
    });
  }

  refresh();
  return { success: true };
}
