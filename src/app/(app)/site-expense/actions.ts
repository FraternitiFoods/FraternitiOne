"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSiteExpenseActor } from "@/lib/site-expense/access";
import { parseAmount } from "@/lib/site-expense/money";
import { isValidDateKey } from "@/lib/site-expense/dates";
import { SiteExpError } from "@/lib/site-expense/service-core";
import {
  approveAllPending, createCategory, createManualEntry, createSite, deleteEntry, renameSite, setApproval, updateAccounting,
} from "@/lib/site-expense/service-entries";
import { removeEntryProof, removeTokenProof, saveRowGiven, setPcChecked } from "@/lib/site-expense/service-token";
import { adjustAdvance, createContract, deleteContract, updateContract } from "@/lib/site-expense/service-contracts";
import { createPurchase } from "@/lib/site-expense/service-purchases";
import {
  createStockIn, createStockItem, createStockOut, deleteStockIn, deleteStockOut, updateStockIn, updateStockItem, updateStockOut,
} from "@/lib/site-expense/service-godown";
import { saveBudgetInfo, saveExpected } from "@/lib/site-expense/service-budget";
import { fixSiteAndRetry, retrySubmission } from "@/lib/site-expense/service-ingest";
import { db } from "@/lib/db";

/** What every action returns. Failures the person can fix come back as `error`; real crashes still throw. */
export type ActionResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: string };

async function run<T extends object>(fn: (actor: Awaited<ReturnType<typeof requireSiteExpenseActor>>) => Promise<T | void>): Promise<ActionResult<T>> {
  let actor;
  try {
    actor = await requireSiteExpenseActor();
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Permission nahi hai." };
  }
  try {
    const out = await fn(actor);
    revalidatePath("/site-expense", "layout");
    return { ok: true, ...((out ?? {}) as T) };
  } catch (e) {
    if (e instanceof SiteExpError) return { ok: false, error: e.message };
    console.error("site-expense action failed:", e);
    return { ok: false, error: "Kuch gadbad hui - dobara try karo." };
  }
}

const id = z.string().min(1).max(100);
const money = z.union([z.number(), z.string()]).transform((v) => parseAmount(v));
const moneyOrNull = z.union([z.number(), z.string(), z.null()]).transform((v) => (v === null || v === "" ? null : parseAmount(v)));
const dateKey = z.string().refine(isValidDateKey, "Sahi date chuno.");
const optText = z.string().max(500).nullish().transform((v) => (v ?? "").trim() || null);
const payType = z.enum(["A", "B", "P"]);
const bad = (msg = "Input sahi nahi hai.") => ({ ok: false as const, error: msg });

// ------------------------------------------------------------ entries / ledger

export async function addManualEntry(input: unknown) {
  const p = z.object({ siteId: id, date: dateKey, particulars: z.string().min(1).max(300), amountPaid: money, amountReceived: moneyOrNull }).safeParse(input);
  if (!p.success || p.data.amountPaid === null) return bad("Date, particulars aur amount paid sahi bharo.");
  const d = p.data;
  return run(async (actor) => ({ id: await createManualEntry({ siteId: d.siteId, date: d.date, particulars: d.particulars, amountPaid: d.amountPaid!, amountReceived: d.amountReceived }, actor) }));
}

export async function removeEntry(entryId: string) {
  return run((actor) => deleteEntry(id.parse(entryId), actor).then(() => ({})));
}

const accountingSchema = z.object({
  amountReceived: moneyOrNull.optional(),
  billReceived: z.boolean().optional(),
  trackingId: optText.optional(),
  filedPrinted: z.boolean().optional(),
  categoryId: id.optional(),
  contractId: id.nullable().optional(),
  payType: payType.nullable().optional(),
  tokenDate: z.string().nullable().optional(),
  tokenSection: z.enum(["SITE", "VENDOR_CONTRACTOR", "OTHER_MISC"]).nullable().optional(),
  tokenPaid: money.optional(),
});

export async function saveAccounting(entryId: string, patch: unknown) {
  const p = accountingSchema.safeParse(patch);
  if (!p.success) return bad();
  if (p.data.tokenPaid === null) return bad("Token Paid me sirf amount likho.");
  return run(async (actor) => ({ changed: await updateAccounting(id.parse(entryId), { ...p.data, tokenPaid: p.data.tokenPaid ?? undefined }, actor) }));
}

export async function toggleTick(entryId: string, slot: string, ticked: boolean) {
  const s = z.enum(["YASH", "KARAN", "ROHIT"]).safeParse(slot);
  if (!s.success) return bad();
  return run(async (actor) => ({ changed: await setApproval(id.parse(entryId), s.data, ticked, actor) }));
}

export async function approveAllForSite(siteId: string, slot: string) {
  const s = z.enum(["YASH", "KARAN", "ROHIT"]).safeParse(slot);
  if (!s.success) return bad();
  return run(async (actor) => ({ count: await approveAllPending(id.parse(siteId), s.data, actor) }));
}

export async function removeProof(proofId: string, kind: "entry" | "token") {
  return run((actor) => (kind === "entry" ? removeEntryProof(id.parse(proofId), actor) : removeTokenProof(id.parse(proofId), actor)).then(() => ({})));
}

// ---------------------------------------------------------------- setup

export async function addSite(name: string) {
  return run(async (actor) => ({ id: await createSite(String(name ?? ""), actor) }));
}
export async function editSiteName(siteId: string, name: string) {
  return run((actor) => renameSite(id.parse(siteId), String(name ?? ""), actor).then(() => ({})));
}
export async function addCategory(input: unknown) {
  const p = z.object({ groupName: z.string().min(1), afterName: z.string().nullish().transform((v) => v || null), name: z.string() }).safeParse(input);
  if (!p.success) return bad();
  return run(async (actor) => ({ id: await createCategory(p.data, actor) }));
}

// ---------------------------------------------------------------- token

export async function saveGiven(day: string, rowKey: string, type: string, given: unknown) {
  const t = payType.safeParse(type);
  const g = money.safeParse(given);
  if (!t.success || !g.success || g.data === null) return bad("Given me sirf amount (number) likho.");
  return run(async (actor) => ({ changed: await saveRowGiven({ day, rowKey: id.parse(rowKey), payType: t.data, given: g.data! }, actor) }));
}
export async function markPcChecked(day: string, checked: boolean) {
  return run((actor) => setPcChecked(day, !!checked, actor).then(() => ({})));
}

// ------------------------------------------------------------ contracts etc.

export async function addContract(input: unknown) {
  const p = z.object({ siteId: id.nullable(), contractor: z.string().min(1).max(100), scope: optText, price: money, letterLink: optText }).safeParse(input);
  if (!p.success || p.data.price === null) return bad("Contractor aur agreed price sahi bharo.");
  const d = p.data;
  return run(async (actor) => ({ id: await createContract({ siteId: d.siteId, contractor: d.contractor, scope: d.scope, price: d.price!, letter: null, letterLink: d.letterLink }, actor) }));
}
export async function editContract(contractId: string, input: unknown) {
  const p = z.object({ scope: optText, price: money, letterLink: optText }).safeParse(input);
  if (!p.success || p.data.price === null) return bad("Agreed price sahi bharo.");
  return run((actor) => updateContract(id.parse(contractId), { scope: p.data.scope, price: p.data.price!, letterLink: p.data.letterLink }, actor).then(() => ({})));
}
export async function removeContract(contractId: string) {
  return run((actor) => deleteContract(id.parse(contractId), actor).then(() => ({})));
}
export async function adjustContractorAdvance(input: unknown) {
  const p = z.object({ masterContractId: id, shareContractId: id, amount: money, categoryId: id, note: optText, date: dateKey.nullish().transform((v) => v ?? null) }).safeParse(input);
  if (!p.success || p.data.amount === null) return bad("Contractor, site, amount aur category chuno.");
  const d = p.data;
  return run(async (actor) => ({ ...(await adjustAdvance({ masterContractId: d.masterContractId, shareContractId: d.shareContractId, amount: d.amount!, categoryId: d.categoryId, note: d.note, date: d.date }, actor)) }));
}
export async function addPurchase(input: unknown) {
  const p = z.object({
    siteId: id, date: dateKey, item: z.string().min(1).max(200), categoryId: id.nullable(), categoryText: z.string().max(100),
    total: money, paidBy: z.enum(["OFFICE", "CONTRACTOR", "OTHER"]), contractId: id.nullable(), covered: z.boolean(),
    settled: moneyOrNull, tokenType: payType.nullable(), proofLink: optText, note: optText,
  }).safeParse(input);
  if (!p.success || p.data.total === null) return bad("Site, item aur total amount sahi bharo.");
  const d = p.data;
  return run(async (actor) => ({
    ...(await createPurchase({ ...d, total: d.total!, settled: d.settled ?? undefined, filledBy: actor.name }, actor)),
  }));
}

// -------------------------------------------------------------- godown

export async function addStockItem(input: unknown) {
  const p = z.object({ name: z.string().min(1).max(100), unit: z.string().min(1).max(20), minStock: money }).safeParse(input);
  if (!p.success || p.data.minStock === null) return bad("Naam, unit aur min stock sahi bharo.");
  return run(async (actor) => ({ id: await createStockItem({ ...p.data, minStock: p.data.minStock! }, actor) }));
}
export async function editStockItem(itemId: string, input: unknown) {
  const p = z.object({ unit: z.string().min(1).max(20), minStock: money }).safeParse(input);
  if (!p.success || p.data.minStock === null) return bad();
  return run((actor) => updateStockItem(id.parse(itemId), { unit: p.data.unit, minStock: p.data.minStock! }, actor).then(() => ({})));
}
const stockInSchema = z.object({ date: dateKey, qty: money, amount: money, vendor: optText, note: optText });
export async function addStockIn(itemId: string, input: unknown) {
  const p = stockInSchema.safeParse(input);
  if (!p.success || p.data.qty === null || p.data.amount === null) return bad("Date, qty aur amount sahi bharo.");
  return run(async (actor) => ({ id: await createStockIn({ itemId: id.parse(itemId), ...p.data, qty: p.data.qty!, amount: p.data.amount! }, actor) }));
}
export async function editStockIn(stockInId: string, input: unknown) {
  const p = stockInSchema.safeParse(input);
  if (!p.success || p.data.qty === null || p.data.amount === null) return bad();
  return run((actor) => updateStockIn(id.parse(stockInId), { ...p.data, qty: p.data.qty!, amount: p.data.amount! }, actor).then(() => ({})));
}
export async function removeStockIn(stockInId: string) {
  return run((actor) => deleteStockIn(id.parse(stockInId), actor).then(() => ({})));
}
const stockOutSchema = z.object({ date: dateKey, qty: money, siteId: id, takenBy: z.string().min(1).max(100), remark: optText });
export async function addStockOut(itemId: string, input: unknown) {
  const p = stockOutSchema.safeParse(input);
  if (!p.success || p.data.qty === null) return bad("Date, qty, site aur kisne liya - sab bharo.");
  return run(async (actor) => ({ ...(await createStockOut({ itemId: id.parse(itemId), ...p.data, qty: p.data.qty! }, actor)) }));
}
export async function editStockOut(stockOutId: string, input: unknown) {
  const p = stockOutSchema.safeParse(input);
  if (!p.success || p.data.qty === null) return bad();
  return run((actor) => updateStockOut(id.parse(stockOutId), { ...p.data, qty: p.data.qty! }, actor).then(() => ({})));
}
export async function removeStockOut(stockOutId: string) {
  return run((actor) => deleteStockOut(id.parse(stockOutId), actor).then(() => ({})));
}

// -------------------------------------------------------------- budget

export async function saveSiteInfo(siteId: string, input: unknown) {
  const p = z.object({
    projectName: optText, startDate: z.string().nullish().transform((v) => v || null), endDate: z.string().nullish().transform((v) => v || null),
    location: optText, manager: optText, areaSqft: moneyOrNull,
  }).safeParse(input);
  if (!p.success) return bad();
  return run((actor) => saveBudgetInfo(id.parse(siteId), p.data, actor).then(() => ({})));
}
export async function saveExpectedCells(siteId: string, cells: unknown) {
  const p = z.array(z.object({ categoryId: id, amount: moneyOrNull })).max(200).safeParse(cells);
  if (!p.success) return bad("Expected amount sahi bharo.");
  return run(async (actor) => {
    await saveExpected(id.parse(siteId), p.data, actor);
    return { saved: p.data.length };
  });
}

// -------------------------------------------------------------- health

export async function retryForm(submissionId: string) {
  return run(async (actor) => {
    const r = await retrySubmission(id.parse(submissionId), actor);
    if (!r.ok) throw new SiteExpError(r.error);
  });
}
export async function fixSiteRetry(submissionId: string, siteId: string) {
  return run(async (actor) => {
    const r = await fixSiteAndRetry(id.parse(submissionId), id.parse(siteId), actor);
    if (!r.ok) throw new SiteExpError(r.error);
  });
}
export async function dismissWarning(submissionId: string) {
  return run(async () => {
    await db.siteExpFormSubmission.update({ where: { id: id.parse(submissionId) }, data: { warning: null } });
  });
}
