import { compareCategories } from "./category-order";
import "server-only";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Actor } from "./access";
import { toContractLite } from "./db-read";
import { dateFromKey } from "./dates";
import { fixSiteInPayload, ingestPayload, planSubmission, type PlanContext } from "./form-plan";
import { createPurchaseTx } from "./service-purchases";
import { fail, isUniqueViolation, writeLog, txn } from "./service-core";
import { insertEntry } from "./service-entries";
import { TRAVEL_ITEMS, OTHERS_LABEL, PETTY_HEADS, OFFICE_PETTY_LABEL } from "./form-plan";

const envelope = z.object({
  form: z.enum(["SITE", "VENDOR", "OFFICE", "PETTY"]),
  responseId: z.string().trim().min(1).max(200),
});

export type IngestResult =
  | { status: "created" | "duplicate"; submissionId: string }
  | { status: "error"; submissionId: string; error: string };

/**
 * Entry point for POST /api/site-expense/forms/ingest. The raw payload is stored FIRST (idempotent on
 * form + response id), then processed. Sending the same response again never creates a second entry.
 */
export async function ingestSubmission(raw: unknown): Promise<IngestResult> {
  const env = envelope.safeParse(raw);
  if (!env.success) throw new Error("form / responseId missing or wrong");
  const { form, responseId } = env.data;

  let sub = await db.siteExpFormSubmission.findUnique({ where: { form_responseId: { form, responseId } } });
  if (sub && sub.status === "PROCESSED") return { status: "duplicate", submissionId: sub.id };
  if (!sub) {
    try {
      sub = await db.siteExpFormSubmission.create({ data: { form, responseId, payload: raw as Prisma.InputJsonValue } });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      sub = await db.siteExpFormSubmission.findUniqueOrThrow({ where: { form_responseId: { form, responseId } } });
      if (sub.status === "PROCESSED") return { status: "duplicate", submissionId: sub.id };
    }
  } else {
    // a resend of an errored / half-done one: keep the newest payload
    await db.siteExpFormSubmission.update({ where: { id: sub.id }, data: { payload: raw as Prisma.InputJsonValue } });
  }
  const r = await processSubmission(sub.id);
  return r.ok ? { status: "created", submissionId: sub.id } : { status: "error", submissionId: sub.id, error: r.error };
}

async function loadContext(): Promise<PlanContext> {
  const [sites, categories, contracts] = await Promise.all([
    db.siteExpSite.findMany({ select: { id: true, name: true } }),
    db.siteExpCategory.findMany({ select: { id: true, name: true, groupName: true } }),
    db.siteExpContract.findMany({ where: { deletedAt: null } }),
  ]);
  return { sites, categories, contracts: contracts.map(toContractLite) };
}

async function markError(id: string, error: string) {
  await db.siteExpFormSubmission.update({
    where: { id },
    data: { status: "ERROR", error: error.slice(0, 500), attempts: { increment: 1 }, processedAt: null },
  });
}

/** Process (or re-process) a stored submission. Safe to call repeatedly. */
export async function processSubmission(submissionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sub = await db.siteExpFormSubmission.findUnique({ where: { id: submissionId } });
  if (!sub) return { ok: false, error: "Submission nahi mili." };
  if (sub.status === "PROCESSED") return { ok: true };
  const parsed = ingestPayload.safeParse(sub.payload);
  if (!parsed.success) {
    const msg = `Payload samajh nahi aaya: ${parsed.error.issues[0]?.path.join(".") ?? ""} ${parsed.error.issues[0]?.message ?? ""}`.trim();
    await markError(submissionId, msg);
    return { ok: false, error: msg };
  }
  try {
    const plan = planSubmission(parsed.data, await loadContext());
    if (!plan.ok) {
      await markError(submissionId, plan.error);
      return { ok: false, error: plan.error };
    }
    await txn(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "SiteExpFormSubmission" WHERE id = ${submissionId} FOR UPDATE`;
      const fresh = await tx.siteExpFormSubmission.findUniqueOrThrow({ where: { id: submissionId } });
      if (fresh.status === "PROCESSED") return;
      const system = { id: null, name: `Form: ${parsed.data.form}` };
      for (const d of plan.entries) await insertEntry(tx, d, d.filledBy ?? system.name, { submissionId });
      if (plan.pettyOffice) {
        const p = plan.pettyOffice;
        await tx.siteExpPettyOffice.create({
          data: { date: dateFromKey(p.date), name: p.name, head: p.head, purpose: p.purpose, amount: p.amount, mode: p.mode, billNo: p.billNo, proofLink: p.proofLink, submissionId },
        });
      }
      if (plan.officePurchase) {
        const o = plan.officePurchase;
        await createPurchaseTx(
          tx,
          {
            siteId: o.siteId, date: o.date, item: o.item, categoryId: o.categoryId, categoryText: o.categoryText, total: o.total, paidBy: o.paidBy,
            contractId: null, covered: false, settled: o.plan.settled, tokenType: o.tokenType, proofLink: o.proofLink, note: o.note, filledBy: o.filledBy,
            source: "OFFICE_FORM", submissionId,
          },
          { id: null, name: o.filledBy || system.name }
        );
      }
      await tx.siteExpFormSubmission.update({
        where: { id: submissionId },
        data: { status: "PROCESSED", error: null, warning: plan.warning, processedAt: new Date(), attempts: { increment: 1 } },
      });
    });
    return { ok: true };
  } catch (e) {
    if (isUniqueViolation(e)) {
      // someone processed the same response a moment ago; the entries exist already
      await db.siteExpFormSubmission.update({ where: { id: submissionId }, data: { status: "PROCESSED", error: null, processedAt: new Date() } });
      return { ok: true };
    }
    const msg = `Server error: ${e instanceof Error ? e.message : String(e)}`;
    await markError(submissionId, msg);
    return { ok: false, error: msg };
  }
}

/** Dashboard "retry" for a submission that failed for a reason outside the payload (e.g. site added meanwhile). */
export async function retrySubmission(id: string, actor: Actor) {
  const r = await processSubmission(id);
  await txn((tx) => writeLog(tx, { actor, entityType: "FormSubmission", entityId: id, action: r.ok ? "RETRY_OK" : "RETRY_FAILED" }));
  return r;
}

/** "Fix site and retry": pick the right site for a "Site nahi mila" submission. */
export async function fixSiteAndRetry(id: string, siteId: string, actor: Actor) {
  const sub = await db.siteExpFormSubmission.findUnique({ where: { id } });
  if (!sub) fail("Submission nahi mili.");
  if (sub.status === "PROCESSED") fail("Ye submission ho chuki hai.");
  const site = await db.siteExpSite.findUnique({ where: { id: siteId } });
  if (!site) fail("Site nahi mili.");
  const parsed = ingestPayload.safeParse(sub.payload);
  if (!parsed.success) fail("Payload samajh nahi aaya - fix nahi ho sakta.");
  const sites = await db.siteExpSite.findMany({ select: { id: true, name: true } });
  const fixed = fixSiteInPayload(parsed.data, sites, site.name);
  await db.siteExpFormSubmission.update({ where: { id }, data: { payload: fixed as unknown as Prisma.InputJsonValue } });
  return retrySubmission(id, actor);
}

/** What the Apps Script needs to keep its dropdowns in sync (GET /api/site-expense/forms/options). */
export async function getFormOptions() {
  const [sites, cats] = await Promise.all([
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    db.siteExpCategory.findMany({ orderBy: [{ groupName: "asc" }, { sortOrder: "asc" }], select: { name: true, groupName: true, isFallback: true, inSiteForm: true, formKind: true, sortOrder: true } }),
  ]);
  cats.sort(compareCategories);
  return {
    sites: sites.map((s) => s.name),
    /** Site form lists: exactly the seeded ones; categories added later on the website are NOT in them. */
    siteForm: {
      mistri: cats.filter((c) => c.inSiteForm && c.formKind === "MISTRI").map((c) => c.name),
      material: cats.filter((c) => c.inSiteForm && c.formKind === "MATERIAL").map((c) => c.name),
      travel: [...TRAVEL_ITEMS],
      othersLabel: OTHERS_LABEL,
    },
    /** Office form list: every category as "Group › Item". */
    officeCategories: cats.filter((c) => !c.isFallback).map((c) => `${c.groupName} › ${c.name}`),
    pettyHeads: [...PETTY_HEADS],
    pettyOfficeLabel: OFFICE_PETTY_LABEL,
  };
}

