import { describe, expect, it } from "vitest";
import { ingestPayload, planSubmission, OTHERS_LABEL, type PlanContext } from "./form-plan";
import { CATEGORY_GROUPS, FALLBACK_CATEGORY } from "./categories-seed";
import { purchaseEntryDraft } from "./drafts";
import type { ContractLite } from "./contract-calc";

const categories = [...CATEGORY_GROUPS.flatMap((g) => g.items.map((name) => ({ name, groupName: g.name }))), { name: FALLBACK_CATEGORY, groupName: "11. Other / Uncategorized" }].map((c, i) => ({ ...c, id: `cat${i}` }));
const idOf = (name: string) => categories.find((c) => c.name === name)!.id;
const sites = [
  { id: "s-mad", name: "Madurai" },
  { id: "s-ayo", name: "Ayodhya" },
  { id: "s-his", name: "Hisar" },
  { id: "s-ash", name: "T- Ashok vihar" },
];
const contracts: ContractLite[] = [
  { id: "k-raju", code: "C-001", siteId: "s-mad", contractor: "Raju Carpenter", label: "Raju Carpenter", price: 100000, deleted: false },
  { id: "k-master", code: "C-002", siteId: null, contractor: "Big Builders", label: "Big Builders", price: 900000, deleted: false },
];
const ctx: PlanContext = { sites, categories, contracts };
const at = "2026-12-07T07:30:00.000Z"; // 13:00 IST, 07 Dec

function plan(body: unknown) {
  return planSubmission(ingestPayload.parse(body), ctx);
}
function okPlan(body: unknown) {
  const p = plan(body);
  if (!p.ok) throw new Error(p.error);
  return p;
}

const siteForm = (f: Record<string, string> = {}) => ({
  form: "SITE",
  responseId: "r1",
  submittedAt: at,
  fileLinks: ["https://drive.google.com/open?id=abc"],
  fields: { name: "Ravi", site: "Madurai", expenseDate: "", kind: "Mistri", category: "Plumbing Labour", payer: "Site Supervisor", mode: "UPI", amount: "1250", vendor: "", details: "", taxInvoice: "Yes", ...f },
});

describe("Site form", () => {
  it("Mistri entry: category as chosen, supervisor = reimbursement pending", () => {
    const p = okPlan(siteForm());
    expect(p.entries).toHaveLength(1);
    expect(p.entries[0]).toMatchObject({
      siteId: "s-mad", date: "2026-12-07", particulars: "Plumbing Labour", amountPaid: 1250, amountReceived: null,
      categoryId: idOf("Plumbing Labour"), originalCategory: "Plumbing Labour", source: "SITE_FORM", billReceived: true, taxInvoice: true,
      filledBy: "Ravi", photoLinks: ["https://drive.google.com/open?id=abc"],
    });
  });
  it("another payer: received = paid and [Payer] in particulars; vendor goes into particulars", () => {
    const p = okPlan(siteForm({ payer: "Office", vendor: "Asian Paints", category: "Paint Material", kind: "Material", taxInvoice: "No" }));
    expect(p.entries[0]).toMatchObject({ particulars: "Paint Material - Asian Paints [Office]", amountReceived: 1250, billReceived: false, taxInvoice: false });
  });
  it("chosen expense date wins over the submit date", () => {
    expect(okPlan(siteForm({ expenseDate: "2026-12-01" })).entries[0].date).toBe("2026-12-01");
  });
  it("Others: the typed name is the category (unknown = Others bucket, no category id)", () => {
    const p = okPlan(siteForm({ category: OTHERS_LABEL, otherCategory: "Glass Work" }));
    expect(p.entries[0]).toMatchObject({ categoryId: null, categoryText: "Glass Work", particulars: "Glass Work" });
  });
  it("Travel: fixed category and 'Travel - <type> - <note>'", () => {
    const p = okPlan(siteForm({ kind: "Travel", category: "", travelType: "Auto / Cab / Rapido", travelNote: "Station to site" }));
    expect(p.entries[0]).toMatchObject({ particulars: "Travel - Auto / Cab / Rapido - Station to site", categoryText: "Site Supervisor Charges (Travel+Food+Stay)" });
  });
  it("unknown site is kept as an error with a message, not dropped", () => {
    const p = plan(siteForm({ site: "Atlantis" }));
    expect(p).toEqual({ ok: false, error: 'Site nahi mila: "Atlantis"' });
  });
  it("amount must be a number", () => {
    const p = plan(siteForm({ amount: "abc" }));
    expect(p.ok).toBe(false);
  });
});

const vendorForm = (f: Record<string, unknown> = {}) => ({
  form: "VENDOR",
  responseId: "v1",
  submittedAt: at,
  fileLinks: [],
  fields: { filledBy: "Mohit", requestType: "Vendor", party: "Ozus", poNumber: "PO-12", natureOfWork: "Furniture", deliverySites: ["Madurai"], siteQty: "", contractorSite: "", totalValue: "100000", receivedTillDate: "20000", newPayment: "30000", paymentType: "A - advance", budgetCategory: "", invoiceNo: "INV1", remarks: "", ...f },
});

describe("Vendor / Contractor form", () => {
  it("single vendor: paid by Office (received = paid), category = Nature of Work, token to Vendor/Contractor today", () => {
    const e = okPlan(vendorForm()).entries[0];
    expect(e).toMatchObject({
      siteId: "s-mad", amountPaid: 30000, amountReceived: 30000, particulars: "Furniture - Ozus (PO PO-12) [Office]", payer: "Office", mode: "OTHER",
      payType: "A", tokenDate: "2026-12-07", tokenSection: "VENDOR_CONTRACTOR", source: "VENDOR_FORM", isAdvance: false,
    });
    expect(e.details).toContain("Balance after this: 50000");
  });
  it("Budget Category beats Nature of Work; no pay type means no token", () => {
    const e = okPlan(vendorForm({ budgetCategory: "Indoor Furniture", paymentType: "" })).entries[0];
    expect(e).toMatchObject({ categoryId: idOf("Indoor Furniture"), payType: null, tokenDate: null, tokenSection: null });
  });
  it("no category text at all falls back to 'Vendor Payment'", () => {
    expect(okPlan(vendorForm({ natureOfWork: "" })).entries[0].categoryText).toBe("Vendor Payment");
  });
  it("pay type with amount 0 does not tokenise", () => {
    expect(okPlan(vendorForm({ newPayment: "0" })).entries[0].payType).toBeNull();
  });
  it("2+ delivery sites: one entry per site, by qty, stock takes its share with no entry", () => {
    const p = okPlan(vendorForm({ deliverySites: ["Madurai", "Ayodhya", "Hisar"], siteQty: "Madurai-6, Ayodhya-9, Hisar-12, STOCK IH-7", totalValue: "102000", receivedTillDate: "0", newPayment: "102000" }));
    expect(p.entries.map((e) => [e.siteId, e.amountPaid, e.splitIndex])).toEqual([["s-mad", 18000, 0], ["s-ayo", 27000, 1], ["s-his", 36000, 2]]);
    expect(p.entries[0].details).toMatch(/Stock hissa Rs 21000/);
    expect(p.entries.every((e) => e.payType === "A")).toBe(true);
  });
  it("2 sites without qty: equal split and warning-free", () => {
    const p = okPlan(vendorForm({ deliverySites: ["Madurai", "Ayodhya"], newPayment: "100.01" }));
    expect(p.entries.map((e) => e.amountPaid)).toEqual([50.01, 50]);
    expect(p.warning).toBeNull();
  });
  it("qty typed but not matching: equal split, with a warning", () => {
    const p = okPlan(vendorForm({ deliverySites: ["Madurai", "Ayodhya"], siteQty: "Madurai-6, Nowhere-3" }));
    expect(p.warning).toMatch(/barabar/);
  });
  it("one unknown site rejects the whole submission (nothing half-created)", () => {
    expect(plan(vendorForm({ deliverySites: ["Madurai", "Atlantis"] })).ok).toBe(false);
  });
  it("site names are matched loosely (spaces / dashes ignored, one partial hit)", () => {
    expect(okPlan(vendorForm({ deliverySites: ["T Ashok Vihar"] })).entries[0].siteId).toBe("s-ash");
    expect(okPlan(vendorForm({ deliverySites: ["Ashok"] })).entries[0].siteId).toBe("s-ash");
  });
  it("contractor: auto-links the site's contract when exactly one matches", () => {
    const p = okPlan(vendorForm({ requestType: "Contractor", party: "Raju Carpenter", contractorSite: "Madurai", deliverySites: [] }));
    expect(p.entries[0].contractId).toBe("k-raju");
    expect(p.warning).toBeNull();
  });
  it("contractor with no matching contract: entry is kept, with a warning", () => {
    const p = okPlan(vendorForm({ requestType: "Contractor", party: "Somebody", contractorSite: "Madurai", deliverySites: [] }));
    expect(p.entries[0].contractId).toBeNull();
    expect(p.warning).toMatch(/auto-link/);
  });
  it("Contractor + Multiple = advance entry: no site, linked to the master contract", () => {
    const e = okPlan(vendorForm({ requestType: "Contractor", party: "Big Builders", contractorSite: "Multiple", deliverySites: [] })).entries[0];
    expect(e).toMatchObject({ siteId: null, isAdvance: true, contractId: "k-master", tokenSection: "VENDOR_CONTRACTOR" });
  });
  it("New Payment Asked is required and numeric", () => {
    expect(plan(vendorForm({ newPayment: "" })).ok).toBe(false);
  });
});

describe("Office / Other payment form (a purchase)", () => {
  const office = (f: Record<string, string> = {}) => ({
    form: "OFFICE", responseId: "o1", submittedAt: at, fileLinks: [],
    fields: { name: "Neha", site: "Hisar", paymentDate: "2026-12-05", category: "4. Kitchen › Equipments", item: "Exhaust fan", total: "10000", paidBy: "Office", payerName: "", balance: "", tokenType: "", proofLink: "", remarks: "", ...f },
  });
  it("Office paid in full: settled = total, no token", () => {
    const p = okPlan(office());
    expect(p.entries).toHaveLength(0);
    expect(p.officePurchase).toMatchObject({ siteId: "s-his", date: "2026-12-05", categoryId: idOf("Equipments"), total: 10000, paidBy: "OFFICE", plan: { settled: 10000, payable: 0, token: null } });
  });
  it("balance pending + token type: token only for the balance", () => {
    const p = okPlan(office({ balance: "4000", tokenType: "B" }));
    expect(p.officePurchase?.plan).toMatchObject({ settled: 6000, payable: 4000, token: { payType: "B", section: "OTHER_MISC", tokenDate: "2026-12-07" } });
  });
  it("balance is clamped to 0..total, and token ignored when nothing is left", () => {
    const p = okPlan(office({ balance: "99999", tokenType: "A" }));
    expect(p.officePurchase?.plan).toMatchObject({ settled: 0, payable: 10000 });
    expect(okPlan(office({ balance: "0", tokenType: "A" })).officePurchase?.plan.token).toBeNull();
  });
  it("someone else paid: payer 'Other' and the name goes in the note", () => {
    const p = okPlan(office({ paidBy: "Someone else", payerName: "Kamal" }));
    expect(p.officePurchase).toMatchObject({ paidBy: "OTHER", note: "Paid by: Kamal" });
    const o = p.officePurchase!;
    const entry = purchaseEntryDraft({ ...o, settled: o.plan.settled, contractorName: null, proofLinks: [], ref: "OP-0001", source: "OFFICE_FORM", token: o.plan.token, filledBy: o.filledBy });
    expect(entry).toMatchObject({ amountPaid: 10000, amountReceived: 10000, source: "OFFICE_FORM", purchaseRef: "OP-0001" });
    expect(entry.particulars).toBe("Equipments - Exhaust fan [Other]");
  });
  it("total must be > 0; unknown site errors", () => {
    expect(plan(office({ total: "0" })).ok).toBe(false);
    expect(plan(office({ site: "Nope" })).ok).toBe(false);
  });
});

describe("Team Petty Cash form", () => {
  const petty = (f: Record<string, string> = {}) => ({
    form: "PETTY", responseId: "p1", submittedAt: at, fileLinks: [],
    fields: { name: "Sunil", siteOrOffice: "Ayodhya", expenseDate: "", head: "Travel", purpose: "Taxi to site", amount: "Rs. 350", paidByMode: "Google Pay UPI", billNo: "", ...f },
  });
  it("site petty: payer Site Supervisor (pending), UPI mode, travel head -> Site Supervisor Charges", () => {
    const e = okPlan(petty()).entries[0];
    expect(e).toMatchObject({ siteId: "s-ayo", amountPaid: 350, amountReceived: null, payer: "Site Supervisor", mode: "UPI", categoryText: "Site Supervisor Charges (Travel+Food+Stay)", source: "PETTY_FORM" });
    expect(e.particulars).toBe("Site Supervisor Charges (Travel+Food+Stay) - Petty: Taxi to site");
  });
  it("Courier head -> Courier; other head -> the head text as the category", () => {
    expect(okPlan(petty({ head: "Courier" })).entries[0].categoryId).toBe(idOf("Courier"));
    expect(okPlan(petty({ head: "Stationery", purpose: "" })).entries[0]).toMatchObject({ categoryId: null, categoryText: "Stationery", particulars: "Stationery - Petty: Stationery" });
  });
  it("mode other than UPI -> OTHER", () => {
    expect(okPlan(petty({ paidByMode: "Cash" })).entries[0].mode).toBe("OTHER");
  });
  it("Office: only in the petty (office) list - no site entry", () => {
    const p = okPlan(petty({ siteOrOffice: "Office / Head Office" }));
    expect(p.entries).toHaveLength(0);
    expect(p.pettyOffice).toMatchObject({ amount: 350, head: "Travel", name: "Sunil" });
  });
  it("amount must be > 0 and a number", () => {
    expect(plan(petty({ amount: "0" })).ok).toBe(false);
    expect(plan(petty({ amount: "x" })).ok).toBe(false);
  });
});

describe("payload validation", () => {
  it("rejects an unknown form or a missing response id", () => {
    expect(ingestPayload.safeParse({ form: "OTHER", responseId: "1", submittedAt: at, fields: {} }).success).toBe(false);
    expect(ingestPayload.safeParse({ ...siteForm(), responseId: "" }).success).toBe(false);
  });
  it("is tolerant to missing optional fields", () => {
    expect(ingestPayload.safeParse({ form: "SITE", responseId: "1", submittedAt: at, fields: {} }).success).toBe(true);
  });
});

describe("fix site and retry", () => {
  it("replaces only the sites that did not match, then the submission goes through", async () => {
    const { fixSiteInPayload } = await import("./form-plan");
    const bad = ingestPayload.parse(vendorForm({ deliverySites: ["Madurai", "Atlantis"] }));
    expect(planSubmission(bad, ctx).ok).toBe(false);
    const fixed = fixSiteInPayload(bad, sites, "Hisar");
    const p = planSubmission(fixed, ctx);
    expect(p.ok && p.entries.map((e) => e.siteId)).toEqual(["s-mad", "s-his"]);
    const siteBad = ingestPayload.parse(siteForm({ site: "Atlantis" }));
    const p2 = planSubmission(fixSiteInPayload(siteBad, sites, "Ayodhya"), ctx);
    expect(p2.ok && p2.entries[0].siteId).toBe("s-ayo");
  });
});
