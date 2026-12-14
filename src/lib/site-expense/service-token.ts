import "server-only";

import type { Actor } from "./access";
import { entryWithTicks, num, toEntryLite } from "./db-read";
import { dateFromKey, isValidDateKey } from "./dates";
import { round2 } from "./money";
import { fail, writeLog, txn } from "./service-core";
import { allocateRowGiven, buildTokenDay } from "./token-calc";
import type { PayType } from "./types";

/**
 * Accounts types "Given" for one row and pay-type column. Per-entry Token Paid stays the single
 * source of truth: the typed total is spread over that row's entries of that type.
 */
export async function saveRowGiven(input: { day: string; rowKey: string; payType: PayType; given: number }, actor: Actor) {
  if (!isValidDateKey(input.day)) fail("Sahi din chuno.");
  return txn(async (tx) => {
    const rows = await tx.siteExpEntry.findMany({
      where: { tokenDate: dateFromKey(input.day), payType: { not: null }, deletedAt: null },
      include: entryWithTicks,
    });
    const entries = rows.map(toEntryLite);
    const day = buildTokenDay(entries, input.day, () => "");
    const row = day.sections.flatMap((s) => s.rows).find((r) => r.key === input.rowKey);
    if (!row) fail("Ye row ab token me nahi hai - page refresh karo.");
    const alloc = allocateRowGiven(row.lineRefs, input.payType, input.given);
    if (!alloc.ok) fail(alloc.error);
    const changed: Record<string, { from: number; to: number }> = {};
    for (const [entryId, paid] of Object.entries(alloc.paid)) {
      const cur = num(rows.find((r) => r.id === entryId)?.tokenPaid);
      if (round2(cur) === round2(paid)) continue;
      await tx.siteExpEntry.update({ where: { id: entryId }, data: { tokenPaid: paid } });
      changed[entryId] = { from: cur, to: paid };
      await writeLog(tx, { actor, entityType: "Entry", entityId: entryId, entryId, action: "UPDATE", oldValue: { tokenPaid: cur }, newValue: { tokenPaid: paid, via: "token row" } });
    }
    return Object.keys(changed).length;
  });
}

export async function addTokenProof(
  input: { day: string; rowKey: string; storageKey: string; fileName: string; mimeType: string; sizeBytes: number },
  actor: Actor
) {
  if (!isValidDateKey(input.day)) fail("Sahi din chuno.");
  return txn(async (tx) => {
    const p = await tx.siteExpTokenProof.create({
      data: { day: dateFromKey(input.day), rowKey: input.rowKey, storageKey: input.storageKey, fileName: input.fileName, mimeType: input.mimeType, sizeBytes: input.sizeBytes, uploadedByName: actor.name },
    });
    await writeLog(tx, { actor, entityType: "TokenProof", entityId: p.id, action: "CREATE", newValue: { day: input.day, rowKey: input.rowKey, file: input.fileName } });
    return p.id;
  });
}

export async function removeTokenProof(proofId: string, actor: Actor) {
  return txn(async (tx) => {
    const p = await tx.siteExpTokenProof.findUnique({ where: { id: proofId } });
    if (!p || p.removedAt) fail("Proof nahi mila.");
    await tx.siteExpTokenProof.update({ where: { id: proofId }, data: { removedAt: new Date(), removedByName: actor.name } });
    await writeLog(tx, { actor, entityType: "TokenProof", entityId: proofId, action: "DELETE", oldValue: { file: p.fileName, rowKey: p.rowKey } });
  });
}

export async function setPcChecked(day: string, checked: boolean, actor: Actor) {
  if (!isValidDateKey(day)) fail("Sahi din chuno.");
  await txn(async (tx) => {
    await tx.siteExpTokenDay.upsert({
      where: { day: dateFromKey(day) },
      create: { day: dateFromKey(day), pcChecked: checked, pcCheckedBy: checked ? actor.name : null, pcCheckedAt: checked ? new Date() : null },
      update: { pcChecked: checked, pcCheckedBy: checked ? actor.name : null, pcCheckedAt: checked ? new Date() : null },
    });
    await writeLog(tx, { actor, entityType: "TokenDay", entityId: day, action: checked ? "PC_CHECKED" : "PC_UNCHECKED" });
  });
}

// ---------------------------------------------------- per-entry payment proof

export async function addEntryProof(
  input: { entryId: string; storageKey: string; fileName: string; mimeType: string; sizeBytes: number },
  actor: Actor
) {
  return txn(async (tx) => {
    const e = await tx.siteExpEntry.findUnique({ where: { id: input.entryId } });
    if (!e || e.deletedAt) fail("Entry nahi mili.");
    const p = await tx.siteExpProof.create({
      data: { entryId: input.entryId, storageKey: input.storageKey, fileName: input.fileName, mimeType: input.mimeType, sizeBytes: input.sizeBytes, uploadedByName: actor.name },
    });
    await writeLog(tx, { actor, entityType: "Proof", entityId: p.id, entryId: input.entryId, action: "CREATE", newValue: { file: input.fileName } });
    return p.id;
  });
}

export async function removeEntryProof(proofId: string, actor: Actor) {
  return txn(async (tx) => {
    const p = await tx.siteExpProof.findUnique({ where: { id: proofId } });
    if (!p || p.removedAt) fail("Proof nahi mila.");
    await tx.siteExpProof.update({ where: { id: proofId }, data: { removedAt: new Date(), removedByName: actor.name } });
    await writeLog(tx, { actor, entityType: "Proof", entityId: proofId, entryId: p.entryId, action: "DELETE", oldValue: { file: p.fileName } });
  });
}
