import "server-only";

import type { Actor } from "./access";
import { advanceBalance } from "./contract-calc";
import { dateFromKey, isValidDateKey, todayKey } from "./dates";
import { baseDraft, resolveCategory, type EntryDraft } from "./drafts";
import { canTickSlot, pendingForSite, setTick } from "./entry-rules";
import { guessCategory } from "./category-guess";
import { entryWithTicks, num, toEntryLite, type Tx } from "./db-read";
import { round2, toPaise } from "./money";
import { fail, writeLog, txn } from "./service-core";
import { changePayType, changeTokenDate, validateTokenPaid } from "./token-calc";
import type { ApproverSlot, PayType, TokenSection } from "./types";

/** Insert one prepared entry. Used by forms, manual entry, purchases, godown and advance adjust. */
export async function insertEntry(tx: Tx, d: EntryDraft, actorName: string, extra: { submissionId?: string | null; actorId?: string | null } = {}) {
  const row = await tx.siteExpEntry.create({
    data: {
      siteId: d.siteId,
      isAdvance: d.isAdvance,
      date: dateFromKey(d.date),
      particulars: d.particulars,
      amountPaid: round2(d.amountPaid),
      amountReceived: d.amountReceived === null ? null : round2(d.amountReceived),
      categoryId: d.categoryId,
      categoryText: d.categoryText,
      originalCategory: d.originalCategory || d.categoryText,
      source: d.source,
      payer: d.payer,
      mode: d.mode,
      filledBy: d.filledBy,
      details: d.details,
      vendorText: d.vendorText,
      taxInvoice: d.taxInvoice,
      billReceived: d.billReceived,
      photoLinks: d.photoLinks,
      payType: d.payType,
      tokenDate: d.tokenDate ? dateFromKey(d.tokenDate) : null,
      tokenSection: d.tokenSection,
      contractId: d.contractId,
      purchaseRef: d.purchaseRef,
      submissionId: extra.submissionId ?? null,
      splitIndex: d.splitIndex,
      createdByName: actorName,
      createdByUserId: extra.actorId ?? null,
    },
  });
  await writeLog(tx, {
    actor: { id: null, name: actorName },
    entityType: "Entry",
    entityId: row.id,
    entryId: row.id,
    action: "CREATE",
    newValue: { source: d.source, siteId: d.siteId, date: d.date, amountPaid: d.amountPaid, particulars: d.particulars },
  });
  return row;
}

// ------------------------------------------------------------------ manual

export type ManualEntryInput = {
  siteId: string;
  date: string;
  particulars: string;
  amountPaid: number;
  amountReceived: number | null;
};

/** Handoff 5.8: date, particulars, amount > 0, optional received; category is guessed; approval pending. */
export async function createManualEntry(input: ManualEntryInput, actor: Actor) {
  const particulars = input.particulars.trim().replace(/\s+/g, " ");
  if (!particulars) fail("Particulars likho.");
  if (!isValidDateKey(input.date)) fail("Sahi date chuno.");
  if (!(toPaise(input.amountPaid) > 0)) fail("Amount paid 0 se zyada hona chahiye.");
  if (input.amountReceived !== null && toPaise(input.amountReceived) < 0) fail("Amount received negative nahi ho sakta.");
  return txn(async (tx) => {
    const site = await tx.siteExpSite.findUnique({ where: { id: input.siteId } });
    if (!site) fail("Site nahi mila.");
    const cats = await tx.siteExpCategory.findMany();
    const guessed = guessCategory(particulars, cats.map((c) => c.name));
    const cat = resolveCategory(guessed, cats);
    const row = await insertEntry(
      tx,
      {
        ...baseDraft({ date: input.date, particulars, amountPaid: input.amountPaid, source: "MANUAL" }),
        siteId: input.siteId,
        amountReceived: input.amountReceived,
        categoryId: cat.id,
        categoryText: cat.text,
        originalCategory: cat.text,
        filledBy: actor.name,
      },
      actor.name,
      { actorId: actor.id }
    );
    return row.id;
  });
}

// ------------------------------------------------------------------ delete

/**
 * Soft delete. Totals, approvals / budget, the token, contract paid and purchase payable are all
 * derived from live entries, so nothing else needs touching - except the rows that point AT the entry.
 */
export async function deleteEntry(entryId: string, actor: Actor) {
  if (actor.role !== "ADMIN") fail("Sirf Admin entry delete kar sakta hai.");
  return txn(async (tx) => {
    const e = await tx.siteExpEntry.findUnique({ where: { id: entryId }, include: { stockOut: true, advanceMove: true } });
    if (!e || e.deletedAt) fail("Entry nahi mili.");
    if (e.source === "GODOWN" || e.stockOut) fail("Ye godown ki entry hai - Godown me Stock Out delete karo, entry khud hat jayegi.");
    if (e.isAdvance && e.contractId && toPaise(num(e.tokenPaid)) > 0) {
      const master = await tx.siteExpContract.findUnique({ where: { id: e.contractId } });
      if (master) {
        const entries = (await tx.siteExpEntry.findMany({ where: { contractId: master.id, isAdvance: true, deletedAt: null }, include: entryWithTicks })).map(toEntryLite);
        const moves = (await tx.siteExpAdvanceMove.findMany({ where: { masterContractId: master.id } })).map((m) => ({ masterContractId: m.masterContractId, entryId: m.entryId, amount: num(m.amount) }));
        const after = entries.map((x) => (x.id === e.id ? { ...x, deleted: true } : x));
        const lite = { id: master.id, code: master.code, siteId: null, contractor: master.contractor, label: master.label, price: num(master.price), deleted: false };
        if (advanceBalance(lite, after, moves) < 0) fail("Is advance me se site me adjust ho chuka hai - pehle wo adjust entries delete karo.");
      }
    }
    await tx.siteExpEntry.update({ where: { id: entryId }, data: { deletedAt: new Date(), deletedByName: actor.name } });
    if (e.advanceMove) await tx.siteExpAdvanceMove.delete({ where: { entryId } });
    await writeLog(tx, { actor, entityType: "Entry", entityId: entryId, entryId, action: "DELETE", oldValue: { particulars: e.particulars, amountPaid: num(e.amountPaid), siteId: e.siteId } });
  });
}

// -------------------------------------------------------------- accounting

export type AccountingPatch = {
  amountReceived?: number | null;
  billReceived?: boolean;
  trackingId?: string | null;
  filedPrinted?: boolean;
  categoryId?: string;
  contractId?: string | null;
  payType?: PayType | null;
  tokenDate?: string | null;
  tokenSection?: TokenSection | null;
  tokenPaid?: number;
};

/** Anyone with ledger access may edit these; date / particulars / amount paid are locked (5.9). */
export async function updateAccounting(entryId: string, patch: AccountingPatch, actor: Actor) {
  return txn(async (tx) => {
    const e = await tx.siteExpEntry.findUnique({ where: { id: entryId }, include: entryWithTicks });
    if (!e || e.deletedAt) fail("Entry nahi mili.");
    const lite = toEntryLite(e);
    const today = todayKey();
    const data: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    const set = (field: string, from: unknown, to: unknown) => {
      if (JSON.stringify(from) === JSON.stringify(to)) return;
      data[field] = to;
      before[field] = from;
      after[field] = to;
    };

    if (patch.amountReceived !== undefined) {
      if (patch.amountReceived !== null && toPaise(patch.amountReceived) < 0) fail("Amount received negative nahi ho sakta.");
      set("amountReceived", lite.amountReceived, patch.amountReceived === null ? null : round2(patch.amountReceived));
    }
    if (patch.billReceived !== undefined) set("billReceived", e.billReceived, patch.billReceived);
    if (patch.trackingId !== undefined) set("trackingId", e.trackingId, patch.trackingId?.trim() || null);
    if (patch.filedPrinted !== undefined) set("filedPrinted", e.filedPrinted, patch.filedPrinted);

    if (patch.categoryId !== undefined) {
      if (e.isAdvance) fail("Advance entry ki category nahi badalti.");
      const cat = await tx.siteExpCategory.findUnique({ where: { id: patch.categoryId } });
      if (!cat) fail("Category nahi mili.");
      if (cat.id !== e.categoryId) {
        data.categoryId = cat.id;
        data.categoryText = cat.name;
        before.category = e.categoryText;
        after.category = cat.name;
      }
    }

    if (patch.contractId !== undefined) {
      if (patch.contractId !== null) {
        const c = await tx.siteExpContract.findUnique({ where: { id: patch.contractId } });
        if (!c || c.deletedAt) fail("Contract nahi mila.");
        if (e.isAdvance ? c.siteId !== null : c.siteId !== e.siteId) fail("Is entry ke liye ye contract nahi chal sakta (site alag hai).");
      }
      set("contractId", e.contractId, patch.contractId);
    }

    // Token fields. Order: pay type first (it fills date/section), then explicit date/section, then paid.
    let payType = lite.payType;
    let tokenDate = lite.tokenDate;
    let tokenSection = lite.tokenSection;
    if (patch.payType !== undefined) {
      const r = changePayType(lite, patch.payType, today);
      if (!r.ok) fail(r.error);
      payType = r.payType;
      tokenDate = r.tokenDate;
      tokenSection = r.tokenSection;
    }
    if (patch.tokenDate !== undefined && patch.tokenDate !== tokenDate) {
      if (patch.tokenDate !== null && !isValidDateKey(patch.tokenDate)) fail("Sahi Token Date likho.");
      const r = changeTokenDate({ payType }, patch.tokenDate, today);
      if (!r.ok) fail(r.error);
      tokenDate = r.tokenDate;
    }
    if (patch.tokenSection !== undefined) {
      if (!payType) fail("Pehle A / B / P chuno, phir Token Section.");
      tokenSection = patch.tokenSection ?? "SITE";
    }
    if (patch.tokenPaid !== undefined) {
      const msg = validateTokenPaid({ amountPaid: lite.amountPaid, payType }, patch.tokenPaid);
      if (msg) fail(msg);
      set("tokenPaid", lite.tokenPaid, round2(patch.tokenPaid));
    }
    set("payType", lite.payType, payType);
    set("tokenDate", lite.tokenDate, tokenDate);
    set("tokenSection", lite.tokenSection, tokenSection);
    if ("tokenDate" in data) data.tokenDate = tokenDate ? dateFromKey(tokenDate) : null;

    if (Object.keys(data).length === 0) return false;
    await tx.siteExpEntry.update({ where: { id: entryId }, data });
    await writeLog(tx, { actor, entityType: "Entry", entityId: entryId, entryId, action: "UPDATE", oldValue: before as never, newValue: after as never });
    return true;
  });
}

// ---------------------------------------------------------------- approval

export async function setApproval(entryId: string, slot: ApproverSlot, ticked: boolean, actor: Actor) {
  if (!canTickSlot(actor, slot)) fail("Ye tick karne ki permission nahi hai.");
  return txn(async (tx) => {
    const e = await tx.siteExpEntry.findUnique({ where: { id: entryId }, include: entryWithTicks });
    if (!e || e.deletedAt) fail("Entry nahi mili.");
    if (e.isAdvance) fail("Advance entry budget ke liye approve nahi hoti - wo site me adjust hone par judti hai.");
    const change = setTick(toEntryLite(e).ticks, slot, ticked, actor.name, new Date());
    if (!change.log) return false;
    if (ticked) {
      await tx.siteExpApproval.upsert({
        where: { entryId_slot: { entryId, slot } },
        create: { entryId, slot, byUserId: actor.id, byName: actor.name },
        update: {},
      });
    } else {
      await tx.siteExpApproval.deleteMany({ where: { entryId, slot } });
    }
    await writeLog(tx, { actor, entityType: "Approval", entityId: entryId, entryId, action: change.log.action, newValue: { slot, by: actor.name } });
    return true;
  });
}

/** "Approve all pending of this site" (the caller confirms first). Ticks one slot on every unticked live entry. */
export async function approveAllPending(siteId: string, slot: ApproverSlot, actor: Actor) {
  if (!canTickSlot(actor, slot)) fail("Ye tick karne ki permission nahi hai.");
  return txn(async (tx) => {
    const rows = await tx.siteExpEntry.findMany({ where: { siteId, deletedAt: null, isAdvance: false }, include: entryWithTicks });
    const pending = pendingForSite(rows.map(toEntryLite), siteId);
    for (const e of pending) {
      await tx.siteExpApproval.create({ data: { entryId: e.id, slot, byUserId: actor.id, byName: actor.name } });
      await writeLog(tx, { actor, entityType: "Approval", entityId: e.id, entryId: e.id, action: "TICK", newValue: { slot, by: actor.name, bulk: true } });
    }
    return pending.length;
  });
}

// ------------------------------------------------------------------- sites

export async function createSite(name: string, actor: Actor) {
  const { validateSiteName, siteNameKey } = await import("./site-match");
  const err = validateSiteName(name);
  if (err) fail(err);
  const clean = name.trim().replace(/\s+/g, " ");
  return txn(async (tx) => {
    const dupe = await tx.siteExpSite.findUnique({ where: { nameKey: siteNameKey(clean) } });
    if (dupe) fail(`"${dupe.name}" naam ki site pehle se hai.`);
    const s = await tx.siteExpSite.create({ data: { name: clean, nameKey: siteNameKey(clean) } });
    await writeLog(tx, { actor, entityType: "Site", entityId: s.id, action: "CREATE", newValue: { name: clean } });
    return s.id;
  });
}

export async function renameSite(siteId: string, name: string, actor: Actor) {
  const { validateSiteName, siteNameKey } = await import("./site-match");
  const err = validateSiteName(name);
  if (err) fail(err);
  const clean = name.trim().replace(/\s+/g, " ");
  return txn(async (tx) => {
    const cur = await tx.siteExpSite.findUnique({ where: { id: siteId } });
    if (!cur) fail("Site nahi mili.");
    const dupe = await tx.siteExpSite.findUnique({ where: { nameKey: siteNameKey(clean) } });
    if (dupe && dupe.id !== siteId) fail(`"${dupe.name}" naam ki site pehle se hai.`);
    await tx.siteExpSite.update({ where: { id: siteId }, data: { name: clean, nameKey: siteNameKey(clean) } });
    await writeLog(tx, { actor, entityType: "Site", entityId: siteId, action: "UPDATE", oldValue: { name: cur.name }, newValue: { name: clean } });
  });
}

// -------------------------------------------------------------- categories

export async function createCategory(input: { groupName: string; afterName: string | null; name: string }, actor: Actor) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) fail("Category ka naam 1 se 60 akshar ka hona chahiye.");
  if (/^[=+\-@]/.test(name)) fail("Naam = + - @ se shuru nahi ho sakta.");
  return txn(async (tx) => {
    const all = await tx.siteExpCategory.findMany();
    if (all.some((c) => c.name.toLowerCase() === name.toLowerCase())) fail("Is naam ki category pehle se hai.");
    if (!all.some((c) => c.groupName === input.groupName)) fail("Group nahi mila.");
    const inGroup = all.filter((c) => c.groupName === input.groupName).sort((a, b) => a.sortOrder - b.sortOrder);
    let sortOrder = (inGroup[inGroup.length - 1]?.sortOrder ?? 0) + 1;
    if (input.afterName) {
      const after = inGroup.find((c) => c.name === input.afterName);
      if (!after) fail("'Kiske baad' wali category is group me nahi hai.");
      sortOrder = after.sortOrder + 1;
      // make room
      await tx.siteExpCategory.updateMany({ where: { groupName: input.groupName, sortOrder: { gte: sortOrder } }, data: { sortOrder: { increment: 1 } } });
    }
    const row = await tx.siteExpCategory.create({ data: { groupName: input.groupName, name, sortOrder, inSiteForm: false, formKind: "NONE" } });
    await writeLog(tx, { actor, entityType: "Category", entityId: row.id, action: "CREATE", newValue: { groupName: input.groupName, name } });
    return row.id;
  });
}
