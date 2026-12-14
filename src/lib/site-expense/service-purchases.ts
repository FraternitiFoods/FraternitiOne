import "server-only";

import type { Actor } from "./access";
import type { Tx } from "./db-read";
import { dateFromKey, isValidDateKey, todayKey } from "./dates";
import { purchaseEntryDraft } from "./drafts";
import { toPaise } from "./money";
import { formatPurchaseRef, planPurchase, type PaidBy } from "./purchase-calc";
import { fail, nextCounter, writeLog, txn } from "./service-core";
import { insertEntry } from "./service-entries";
import type { PayType } from "./types";

export type PurchaseInput = {
  siteId: string;
  date: string;
  item: string;
  categoryId: string | null;
  categoryText: string;
  total: number;
  paidBy: PaidBy;
  contractId: string | null;
  covered: boolean;
  settled?: number;
  tokenType: PayType | null;
  proofLink: string | null;
  note: string | null;
  filledBy: string;
  source?: "PURCHASE" | "OFFICE_FORM";
  submissionId?: string | null;
};

/** Create a purchase in the caller's transaction (also used by the Office form ingest). */
export async function createPurchaseTx(tx: Tx, input: PurchaseInput, actor: { id: string | null; name: string }) {
  const item = input.item.trim().replace(/\s+/g, " ");
  if (!item) fail("Item / kharcha likho.");
  if (!isValidDateKey(input.date)) fail("Sahi date chuno.");
  const site = await tx.siteExpSite.findUnique({ where: { id: input.siteId } });
  if (!site) fail("Site nahi mili.");
  let contractor: string | null = null;
  if (input.contractId) {
    const c = await tx.siteExpContract.findUnique({ where: { id: input.contractId } });
    if (!c || c.deletedAt || c.siteId !== input.siteId) fail("Is site ka contract chuno.");
    contractor = c.contractor;
  }
  const plan = planPurchase(
    { total: input.total, paidBy: input.paidBy, covered: input.covered, contractId: input.contractId, settled: input.settled, tokenType: input.tokenType },
    todayKey()
  );
  if (!plan.ok) fail(plan.error);
  const ref = formatPurchaseRef(await nextCounter(tx, "purchase"));
  const categoryText = input.categoryText.trim();

  let entryId: string | null = null;
  if (plan.createEntry) {
    const entry = await insertEntry(
      tx,
      purchaseEntryDraft({
        siteId: input.siteId,
        date: input.date,
        item,
        categoryId: input.categoryId,
        categoryText,
        total: input.total,
        settled: plan.settled,
        paidBy: input.paidBy,
        contractorName: contractor,
        filledBy: input.filledBy,
        note: input.note,
        proofLinks: input.proofLink ? [input.proofLink] : [],
        ref,
        source: input.source ?? "PURCHASE",
        token: plan.token,
      }),
      actor.name,
      { actorId: actor.id, submissionId: input.submissionId ?? null }
    );
    entryId = entry.id;
  }
  const row = await tx.siteExpPurchase.create({
    data: {
      ref,
      siteId: input.siteId,
      date: dateFromKey(input.date),
      item,
      categoryText: categoryText || item,
      categoryId: input.categoryId,
      total: input.total,
      paidBy: input.paidBy,
      contractId: input.contractId,
      covered: input.covered,
      settled: plan.settled,
      tokenType: input.tokenType,
      proofLink: input.proofLink,
      note: input.note,
      entryId,
      enteredByName: actor.name,
    },
  });
  await writeLog(tx, { actor, entityType: "Purchase", entityId: row.id, entryId, action: "CREATE", newValue: { ref, total: input.total, covered: input.covered } });
  return { ref, entryId, purchaseId: row.id };
}

export async function createPurchase(input: PurchaseInput, actor: Actor) {
  if (!(toPaise(input.total) > 0)) fail("Total amount 0 se zyada likho.");
  return txn((tx) => createPurchaseTx(tx, input, actor));
}
