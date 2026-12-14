import "server-only";

import type { Actor } from "./access";
import {
  advanceBalance,
  formatContractCode,
  nextContractLabel,
  validateAdvanceAdjust,
} from "./contract-calc";
import { entryWithTicks, num, toContractLite, toEntryLite } from "./db-read";
import { isValidDateKey, todayKey } from "./dates";
import { baseDraft, withPayerRule } from "./drafts";
import { toPaise } from "./money";
import { fail, nextCounter, writeLog, txn } from "./service-core";
import { insertEntry } from "./service-entries";

export type ContractInput = {
  /** null = "Multiple" (master contract of a multi-site contractor) */
  siteId: string | null;
  contractor: string;
  scope: string | null;
  price: number;
  letter: { storageKey: string; fileName: string } | null;
  letterLink: string | null;
};

export async function createContract(input: ContractInput, actor: Actor) {
  const contractor = input.contractor.trim().replace(/\s+/g, " ");
  if (!contractor) fail("Contractor ka naam likho.");
  if (!(toPaise(input.price) > 0)) fail("Agreed price 0 se zyada likho.");
  return txn(async (tx) => {
    if (input.siteId) {
      const site = await tx.siteExpSite.findUnique({ where: { id: input.siteId } });
      if (!site) fail("Site nahi mili.");
    }
    const same = await tx.siteExpContract.findMany({ where: { siteId: input.siteId, deletedAt: null }, select: { label: true } });
    const label = nextContractLabel(contractor, same.map((c) => c.label));
    const code = formatContractCode(await nextCounter(tx, "contract"));
    const row = await tx.siteExpContract.create({
      data: {
        code,
        date: new Date(`${todayKey()}T00:00:00.000Z`),
        siteId: input.siteId,
        contractor,
        label,
        scope: input.scope?.trim() || null,
        price: input.price,
        letterKey: input.letter?.storageKey ?? null,
        letterName: input.letter?.fileName ?? null,
        letterLink: input.letterLink?.trim() || null,
        enteredByName: actor.name,
      },
    });
    await writeLog(tx, { actor, entityType: "Contract", entityId: row.id, action: "CREATE", newValue: { code, siteId: input.siteId, contractor, price: input.price } });
    return row.id;
  });
}

export async function updateContract(
  id: string,
  patch: { scope?: string | null; price?: number; letter?: { storageKey: string; fileName: string } | null; letterLink?: string | null },
  actor: Actor
) {
  return txn(async (tx) => {
    const c = await tx.siteExpContract.findUnique({ where: { id } });
    if (!c || c.deletedAt) fail("Contract nahi mila.");
    const data: Record<string, unknown> = {};
    if (patch.scope !== undefined) data.scope = patch.scope?.trim() || null;
    if (patch.price !== undefined) {
      if (!(toPaise(patch.price) > 0)) fail("Agreed price 0 se zyada likho.");
      data.price = patch.price;
    }
    if (patch.letter !== undefined) {
      data.letterKey = patch.letter?.storageKey ?? null;
      data.letterName = patch.letter?.fileName ?? null;
    }
    if (patch.letterLink !== undefined) data.letterLink = patch.letterLink?.trim() || null;
    if (Object.keys(data).length === 0) return;
    await tx.siteExpContract.update({ where: { id }, data });
    await writeLog(tx, { actor, entityType: "Contract", entityId: id, action: "UPDATE", oldValue: { scope: c.scope, price: num(c.price) }, newValue: data as never });
  });
}

/** Admin only. A contract with live entries on it cannot be deleted (it would orphan their link). */
export async function deleteContract(id: string, actor: Actor) {
  if (actor.role !== "ADMIN") fail("Sirf Admin contract delete kar sakta hai.");
  await txn(async (tx) => {
    const c = await tx.siteExpContract.findUnique({ where: { id } });
    if (!c || c.deletedAt) fail("Contract nahi mila.");
    const used = await tx.siteExpEntry.count({ where: { contractId: id, deletedAt: null } });
    if (used > 0) fail(`Is contract par ${used} entry judi hai - pehle unka contract hatao.`);
    await tx.siteExpContract.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeLog(tx, { actor, entityType: "Contract", entityId: id, action: "DELETE", oldValue: { code: c.code, contractor: c.contractor } });
  });
}

/**
 * Advance adjust (5.14): moves part of a multi-site contractor's advance onto one site. Creates a normal
 * site entry (payer Office, received = paid, linked to the site's share contract, approval pending) and the
 * move that reduces the advance balance. The master row is locked so two adjusts cannot overspend.
 */
export async function adjustAdvance(
  input: { masterContractId: string; shareContractId: string; amount: number; categoryId: string; note: string | null; date: string | null },
  actor: Actor
) {
  const date = input.date && isValidDateKey(input.date) ? input.date : todayKey();
  return txn(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "SiteExpContract" WHERE id = ${input.masterContractId} FOR UPDATE`;
    const masterRow = await tx.siteExpContract.findUnique({ where: { id: input.masterContractId } });
    if (!masterRow || masterRow.deletedAt || masterRow.siteId !== null) fail("Master (Multiple) contract nahi mila.");
    const shares = (await tx.siteExpContract.findMany({ where: { deletedAt: null, siteId: { not: null } } }))
      .filter((c) => c.contractor.trim().toLowerCase() === masterRow.contractor.trim().toLowerCase())
      .map(toContractLite);
    const entries = (await tx.siteExpEntry.findMany({ where: { contractId: masterRow.id, isAdvance: true, deletedAt: null }, include: entryWithTicks })).map(toEntryLite);
    const moves = (await tx.siteExpAdvanceMove.findMany({ where: { masterContractId: masterRow.id } })).map((m) => ({ masterContractId: m.masterContractId, entryId: m.entryId, amount: num(m.amount) }));
    const master = toContractLite(masterRow);
    const balance = advanceBalance(master, entries, moves.filter((m) => m.masterContractId === master.id));
    const err = validateAdvanceAdjust({ amount: input.amount, balance, shareContractId: input.shareContractId, shareContracts: shares });
    if (err) fail(err);
    const share = shares.find((c) => c.id === input.shareContractId)!;
    const cat = await tx.siteExpCategory.findUnique({ where: { id: input.categoryId } });
    if (!cat) fail("Category chuno.");
    const note = input.note?.trim() || "";
    const entry = await insertEntry(
      tx,
      withPayerRule({
        ...baseDraft({ date, particulars: `${cat.name} - ${master.contractor} [Advance se]`, amountPaid: input.amount, source: "ADVANCE_ADJUST" }),
        siteId: share.siteId,
        categoryId: cat.id,
        categoryText: cat.name,
        originalCategory: cat.name,
        payer: "Office",
        mode: "OTHER",
        filledBy: "Advance adjust",
        vendorText: `${master.contractor} [Advance se]`,
        details: `Advance adjust | ${master.contractor} ke advance me se Rs ${input.amount}${note ? ` | ${note}` : ""}`,
        contractId: share.id,
      }),
      actor.name,
      { actorId: actor.id }
    );
    await tx.siteExpAdvanceMove.create({
      data: { masterContractId: master.id, shareContractId: share.id, entryId: entry.id, amount: input.amount, date: new Date(`${date}T00:00:00.000Z`), note: note || null, createdByName: actor.name },
    });
    await writeLog(tx, { actor, entityType: "AdvanceMove", entityId: entry.id, entryId: entry.id, action: "CREATE", newValue: { master: master.code, share: share.code, amount: input.amount } });
    return { entryId: entry.id, balanceAfter: Math.round((balance - input.amount) * 100) / 100 };
  });
}
