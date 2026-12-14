import { z } from "zod";
import { isMultipleSite, autoLinkContract, type ContractLite } from "./contract-calc";
import {
  baseDraft,
  resolveCategory,
  withPayerRule,
  type CategoryRef,
  type EntryDraft,
} from "./drafts";
import { entryDateKey, istDateKey } from "./dates";
import { parseAmount, round2 } from "./money";
import { matchSite } from "./site-match";
import { splitVendorAmounts } from "./vendor-split";
import { planPurchase, type PurchasePlan } from "./purchase-calc";
import type { PayType } from "./types";

/**
 * Turns one Google Form response into entries (handoff 5.4 - 5.7). Pure: the
 * caller passes the current sites / categories / contracts and saves the result.
 * Anything wrong (unknown site, amount not a number) becomes an ERROR plan with a
 * human message - the raw payload is already stored, so it can be fixed and retried.
 */

export const OTHERS_LABEL = "Others (list me nahi hai - apni category likho)";
export const TRAVEL_CATEGORY = "Site Supervisor Charges (Travel+Food+Stay)";
export const TRAVEL_ITEMS: readonly string[] = [
  "Bus / Train / Flight ticket",
  "Auto / Cab / Rapido",
  "Petrol / Fuel",
  "Hotel / Stay",
  "Food",
  "Other travel kharcha",
];
export const OFFICE_PETTY_LABEL = "Office / Head Office";
export const PETTY_HEADS: readonly string[] = ["Travel", "Food", "Courier", "Other"];

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? "" : String(v).trim()));
const list = z
  .union([z.array(z.string()), z.string()])
  .nullish()
  .transform((v) => (Array.isArray(v) ? v.map((x) => x.trim()).filter(Boolean) : v ? [v.trim()] : []));

const base = {
  responseId: z.string().trim().min(1).max(200),
  submittedAt: z.string().trim().min(1),
  email: text.optional(),
  fileLinks: list.default([]),
};

export const sitePayload = z.object({
  ...base,
  form: z.literal("SITE"),
  fields: z.object({
    name: text,
    site: text,
    expenseDate: text,
    kind: text, // Mistri | Material | Travel
    category: text, // item chosen from the Mistri / Material list
    otherCategory: text,
    travelType: text,
    travelNote: text,
    payer: text,
    mode: text,
    amount: text,
    vendor: text,
    details: text,
    taxInvoice: text, // Yes | No
  }),
});

export const vendorPayload = z.object({
  ...base,
  form: z.literal("VENDOR"),
  fields: z.object({
    filledBy: text,
    requestType: text, // Vendor | Contractor
    party: text,
    poNumber: text,
    natureOfWork: text,
    deliverySites: list, // Vendor: checkboxes
    siteQty: text,
    contractorSite: text, // Contractor: list or "Multiple"
    totalValue: text,
    receivedTillDate: text,
    newPayment: text,
    paymentType: text, // A / B / P
    budgetCategory: text,
    invoiceNo: text,
    remarks: text,
  }),
});

export const officePayload = z.object({
  ...base,
  form: z.literal("OFFICE"),
  fields: z.object({
    name: text,
    site: text,
    paymentDate: text,
    category: text, // "Group › Item"
    item: text,
    total: text,
    paidBy: text, // Office | Someone else
    payerName: text,
    balance: text,
    tokenType: text,
    proofLink: text,
    remarks: text,
  }),
});

export const pettyPayload = z.object({
  ...base,
  form: z.literal("PETTY"),
  fields: z.object({
    name: text,
    siteOrOffice: text,
    expenseDate: text,
    head: text,
    purpose: text,
    amount: text,
    paidByMode: text,
    billNo: text,
  }),
});

export const ingestPayload = z.discriminatedUnion("form", [sitePayload, vendorPayload, officePayload, pettyPayload]);
export type IngestPayload = z.infer<typeof ingestPayload>;

export type PlanContext = {
  sites: readonly { id: string; name: string }[];
  categories: readonly CategoryRef[];
  contracts: readonly (ContractLite & { siteId: string | null })[];
};

export type PettyOfficeDraft = {
  date: string;
  name: string;
  head: string;
  purpose: string | null;
  amount: number;
  mode: string | null;
  billNo: string | null;
  proofLink: string | null;
};

export type OfficePurchaseDraft = {
  siteId: string;
  date: string;
  item: string;
  categoryId: string | null;
  categoryText: string;
  total: number;
  paidBy: "OFFICE" | "OTHER";
  plan: Extract<PurchasePlan, { ok: true }>;
  tokenType: PayType | null;
  proofLink: string | null;
  note: string | null;
  filledBy: string;
};

export type Plan =
  | { ok: false; error: string }
  | {
      ok: true;
      entries: EntryDraft[];
      pettyOffice: PettyOfficeDraft | null;
      /** Office form: the caller allocates the OP-ref and builds the entry with purchaseEntryDraft(). */
      officePurchase: OfficePurchaseDraft | null;
      warning: string | null;
    };

const fail = (error: string): Plan => ({ ok: false, error });
const okPlan = (entries: EntryDraft[], warning: string | null = null): Plan => ({
  ok: true,
  entries,
  pettyOffice: null,
  officePurchase: null,
  warning,
});

function submitted(payload: { submittedAt: string }): Date {
  const d = new Date(payload.submittedAt);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function findTravelCategory(categories: readonly CategoryRef[]): { id: string | null; text: string } {
  const hit = categories.find((c) => /^site supervisor charges/i.test(c.name));
  return hit ? { id: hit.id, text: hit.name } : { id: null, text: TRAVEL_CATEGORY };
}

function parsePayType(raw: string): PayType | null {
  const c = raw.trim().toUpperCase().charAt(0);
  return c === "A" || c === "B" || c === "P" ? c : null;
}

export function planSubmission(payload: IngestPayload, ctx: PlanContext): Plan {
  switch (payload.form) {
    case "SITE":
      return planSiteForm(payload, ctx);
    case "VENDOR":
      return planVendorForm(payload, ctx);
    case "OFFICE":
      return planOfficeForm(payload, ctx);
    case "PETTY":
      return planPettyForm(payload, ctx);
  }
}

// ------------------------------------------------------------------ site form

function planSiteForm(p: z.infer<typeof sitePayload>, ctx: PlanContext): Plan {
  const f = p.fields;
  const site = matchSite(f.site, ctx.sites, { loose: false });
  if (site.kind !== "match") return fail(`Site nahi mila: "${f.site}"`);
  const amount = parseAmount(f.amount);
  if (amount === null) return fail(`Amount number nahi hai: "${f.amount}"`);

  const isTravel = /^travel/i.test(f.kind) || f.travelType !== "";
  let cat: { id: string | null; text: string };
  let particulars: string;
  if (isTravel) {
    cat = findTravelCategory(ctx.categories);
    particulars = `Travel - ${f.travelType}${f.travelNote ? ` - ${f.travelNote}` : ""}`;
  } else {
    const chosen = f.category === OTHERS_LABEL ? f.otherCategory || "Others" : f.category;
    if (!chosen) return fail("Category nahi mili.");
    cat = resolveCategory(chosen, ctx.categories);
    particulars = `${cat.text}${f.vendor ? ` - ${f.vendor}` : ""}`;
  }
  const taxYes = /^yes$/i.test(f.taxInvoice);
  const draft = withPayerRule({
    ...baseDraft({
      date: entryDateKey(f.expenseDate, submitted(p)),
      particulars,
      amountPaid: amount,
      source: "SITE_FORM",
    }),
    siteId: site.site.id,
    categoryId: cat.id,
    categoryText: cat.text,
    originalCategory: cat.text,
    payer: f.payer || null,
    mode: f.mode || null,
    filledBy: f.name || null,
    details: f.details || null,
    vendorText: f.vendor || null,
    taxInvoice: f.taxInvoice ? taxYes : null,
    billReceived: taxYes,
    photoLinks: p.fileLinks,
  });
  return okPlan([draft]);
}

// ---------------------------------------------------------------- vendor form

function planVendorForm(p: z.infer<typeof vendorPayload>, ctx: PlanContext): Plan {
  const f = p.fields;
  const isVendor = /vendor/i.test(f.requestType);
  const party = f.party.replace(/\s+/g, " ").trim();
  if (!party) return fail("Vendor / Contractor ka naam nahi hai.");
  const ask = parseAmount(f.newPayment);
  if (ask === null) return fail(`New Payment Asked number nahi hai: "${f.newPayment}"`);
  const total = parseAmount(f.totalValue) ?? 0;
  const received = parseAmount(f.receivedTillDate) ?? 0;
  const payType = parsePayType(f.paymentType);
  const submit = submitted(p);
  const day = istDateKey(submit);
  const catText = f.budgetCategory || f.natureOfWork || (isVendor ? "Vendor Payment" : "Contractor Payment");
  const cat = resolveCategory(catText, ctx.categories);
  const vendorText = party + (f.poNumber ? ` (PO ${f.poNumber})` : "");

  // Which site(s)?
  type Target = { siteId: string | null; siteName: string; advance: boolean };
  const targets: Target[] = [];
  let stockNote: string | null = null;
  const rawSites = isVendor ? f.deliverySites : f.contractorSite ? [f.contractorSite] : [];
  if (rawSites.length === 0) return fail("Site nahi mila: (khaali)");
  if (!isVendor && isMultipleSite(rawSites[0])) {
    targets.push({ siteId: null, siteName: "Multiple", advance: true });
  } else {
    for (const raw of rawSites) {
      const m = matchSite(raw, ctx.sites, { loose: true });
      if (m.kind !== "match") return fail(`Site nahi mila: "${raw}"`);
      targets.push({ siteId: m.site.id, siteName: m.site.name, advance: false });
    }
  }

  const multi = isVendor && targets.length >= 2;
  let warning: string | null = null;
  const shares = multi
    ? splitVendorAmounts({ sites: targets.map((t) => t.siteName), qtyText: f.siteQty, amounts: { total, received, ask } })
    : null;
  if (shares) {
    warning = shares.warning;
    if (shares.stock) stockNote = `Stock hissa Rs ${shares.stock.amounts.ask} site me nahi gaya`;
  }

  const entries: EntryDraft[] = targets.map((t, i) => {
    const amounts = shares ? shares.parts[i].amounts : { total, received, ask };
    const remarks = [
      f.remarks,
      shares
        ? `Multi-site (${targets.length} site): ${shares.byQty ? `qty ${shares.parts[i].weight}` : "barabar"} | PO ka total Rs ${total}, new payment Rs ${ask} me se is site ka Rs ${amounts.ask}${stockNote ? ` | ${stockNote}` : ""}`
        : "",
    ]
      .filter(Boolean)
      .join(" | ");
    const details =
      `${isVendor ? "Vendor" : "Contractor"} payment | Total: ${amounts.total} | Received till date: ${amounts.received} | New ask: ${amounts.ask} | Balance after this: ${round2(amounts.total - amounts.received - amounts.ask)}` +
      `${payType ? ` | Type: ${payType}` : ""}` +
      `${!isVendor && f.natureOfWork ? ` | Work: ${f.natureOfWork}` : ""}` +
      `${f.invoiceNo ? ` | Invoice: ${f.invoiceNo}` : ""}` +
      `${remarks ? ` | Remarks: ${remarks}` : ""}`;
    let contractId: string | null = null;
    if (!isVendor) {
      const link = autoLinkContract(party, ctx.contracts, t.siteId);
      contractId = link?.id ?? null;
      if (!link) {
        warning = [warning, t.advance ? "Master contract (Multiple) nahi mila - Contractor khaali" : "Contract auto-link nahi hua (0 ya 2+ match)"]
          .filter(Boolean)
          .join("; ");
      }
    }
    const token = payType && ask > 0 && amounts.ask > 0;
    return withPayerRule({
      ...baseDraft({
        date: day,
        particulars: `${cat.text} - ${vendorText}`,
        amountPaid: amounts.ask,
        source: "VENDOR_FORM",
      }),
      siteId: t.siteId,
      isAdvance: t.advance,
      categoryId: cat.id,
      categoryText: cat.text,
      originalCategory: cat.text,
      payer: "Office",
      mode: "OTHER",
      filledBy: f.filledBy || null,
      details,
      vendorText,
      photoLinks: p.fileLinks,
      payType: token ? payType : null,
      tokenDate: token ? day : null,
      tokenSection: token ? "VENDOR_CONTRACTOR" : null,
      contractId,
      splitIndex: i,
    });
  });
  return okPlan(entries, warning);
}

// ---------------------------------------------------------------- office form

function planOfficeForm(p: z.infer<typeof officePayload>, ctx: PlanContext): Plan {
  const f = p.fields;
  const site = matchSite(f.site, ctx.sites, { loose: false });
  if (site.kind !== "match") return fail(`Site nahi mila: "${f.site}"`);
  const total = parseAmount(f.total);
  if (total === null || !(total > 0)) return fail(`Total amount number nahi hai: "${f.total}"`);
  if (!f.item) return fail("Payment for (item / work) khaali hai.");
  const itemPart = f.category.includes("›") ? f.category.split("›").slice(1).join("›").trim() : f.category;
  if (!itemPart) return fail("Budget category khaali hai.");
  const cat = resolveCategory(itemPart, ctx.categories);
  const left = Math.max(0, Math.min(parseAmount(f.balance) ?? 0, total));
  const paidBy = /^office$/i.test(f.paidBy) ? "OFFICE" : "OTHER";
  const tokenType = parsePayType(f.tokenType);
  const day = entryDateKey(f.paymentDate, submitted(p));
  const plan = planPurchase(
    { total, paidBy, covered: false, contractId: null, settled: total - left, tokenType: left > 0 ? tokenType : null },
    istDateKey(submitted(p))
  );
  if (!plan.ok) return fail(plan.error);
  const note = [paidBy === "OTHER" && f.payerName ? `Paid by: ${f.payerName}` : "", f.remarks].filter(Boolean).join(" | ");
  return {
    ok: true,
    entries: [],
    pettyOffice: null,
    warning: null,
    officePurchase: {
      siteId: site.site.id,
      date: day,
      item: f.item,
      categoryId: cat.id,
      categoryText: cat.text,
      total,
      paidBy,
      plan,
      tokenType: left > 0 ? tokenType : null,
      proofLink: f.proofLink || p.fileLinks[0] || null,
      note: note || null,
      filledBy: f.name,
    },
  };
}

// ---------------------------------------------------------------- petty cash

function pettyCategory(head: string, categories: readonly CategoryRef[]): { id: string | null; text: string } {
  const h = head.trim().toLowerCase();
  if (/travel|conveyance|food|refresh|stay|hotel|ticket/.test(h)) return findTravelCategory(categories);
  if (h === "courier") {
    const c = categories.find((x) => x.name.toLowerCase() === "courier");
    if (c) return { id: c.id, text: c.name };
  }
  return resolveCategory(head.trim() || "Petty Cash", categories);
}

function planPettyForm(p: z.infer<typeof pettyPayload>, ctx: PlanContext): Plan {
  const f = p.fields;
  const amount = parseAmount(f.amount);
  if (amount === null || !(amount > 0)) return fail(`Amount number nahi hai: "${f.amount}"`);
  const raw = f.siteOrOffice.replace(/\s+/g, " ").trim();
  const date = entryDateKey(f.expenseDate, submitted(p));
  const mode = /upi/i.test(f.paidByMode) ? "UPI" : "OTHER";

  if (!raw || raw.toLowerCase() === OFFICE_PETTY_LABEL.toLowerCase() || /^(office|head office|ho)$/i.test(raw)) {
    return {
      ok: true,
      entries: [],
      officePurchase: null,
      warning: null,
      pettyOffice: {
        date,
        name: f.name,
        head: f.head,
        purpose: f.purpose || null,
        amount,
        mode: f.paidByMode || null,
        billNo: f.billNo || null,
        proofLink: p.fileLinks[0] ?? null,
      },
    };
  }
  const site = matchSite(raw, ctx.sites, { loose: true });
  if (site.kind !== "match") return fail(`Site nahi mila: "${raw}"`);
  const cat = pettyCategory(f.head, ctx.categories);
  const why = f.purpose.replace(/\s+/g, " ").trim();
  const details =
    `Team petty cash | Head: ${f.head} | Paid by: ${f.paidByMode}` +
    `${f.expenseDate ? ` | Expense date: ${date}` : ""}` +
    `${f.billNo ? ` | Bill No: ${f.billNo}` : ""}` +
    `${why ? ` | ${why}` : ""}`;
  const draft = withPayerRule({
    ...baseDraft({
      date,
      particulars: `${cat.text} - Petty: ${why || f.head}`,
      amountPaid: amount,
      source: "PETTY_FORM",
    }),
    siteId: site.site.id,
    categoryId: cat.id,
    categoryText: cat.text,
    originalCategory: cat.text,
    payer: "Site Supervisor",
    mode,
    filledBy: f.name || null,
    details,
    vendorText: `Petty: ${why || f.head}`,
    photoLinks: p.fileLinks,
  });
  return okPlan([draft]);
}

// ------------------------------------------------------------ fix & retry

/**
 * "Fix site and retry" (handoff 5.3): the site(s) that did not match are replaced by the site the admin
 * picked in the stored payload, then the submission is processed again. Sites that already match are kept.
 */
export function fixSiteInPayload(
  payload: IngestPayload,
  sites: readonly { id: string; name: string }[],
  replacement: string
): IngestPayload {
  const unmatched = (raw: string, loose: boolean) => matchSite(raw, sites, { loose }).kind !== "match";
  switch (payload.form) {
    case "SITE":
    case "OFFICE":
      return { ...payload, fields: { ...payload.fields, site: replacement } } as IngestPayload;
    case "PETTY":
      return { ...payload, fields: { ...payload.fields, siteOrOffice: replacement } };
    case "VENDOR": {
      const f = payload.fields;
      const isVendor = /vendor/i.test(f.requestType);
      if (isVendor) {
        const next = f.deliverySites.map((s) => (unmatched(s, true) ? replacement : s));
        return { ...payload, fields: { ...f, deliverySites: [...new Set(next)] } };
      }
      if (f.contractorSite && !isMultipleSite(f.contractorSite) && unmatched(f.contractorSite, true)) {
        return { ...payload, fields: { ...f, contractorSite: replacement } };
      }
      return payload;
    }
  }
}
