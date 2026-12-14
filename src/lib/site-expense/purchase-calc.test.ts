import { describe, expect, it } from "vitest";
import { purchaseEntryDraft } from "./drafts";
import { formatPurchaseRef, planPurchase, purchasePayable } from "./purchase-calc";
import { buildTokenDay } from "./token-calc";
import { makeEntry } from "./test-fixtures";

const TODAY = "2026-12-07";

describe("purchases (5.12)", () => {
  it("formats refs", () => {
    expect(formatPurchaseRef(1)).toBe("OP-0001");
    expect(formatPurchaseRef(123)).toBe("OP-0123");
  });
  it("covered by the contract: register only, no entry / budget / token", () => {
    const p = planPurchase({ total: 5000, paidBy: "CONTRACTOR", covered: true, contractId: "k1", tokenType: "A" }, TODAY);
    expect(p).toMatchObject({ ok: true, createEntry: false, token: null });
  });
  it("covered or contractor-paid needs a contract", () => {
    expect(planPurchase({ total: 5000, paidBy: "OFFICE", covered: true, contractId: null, tokenType: null }, TODAY).ok).toBe(false);
    expect(planPurchase({ total: 5000, paidBy: "CONTRACTOR", covered: false, contractId: null, tokenType: null }, TODAY).ok).toBe(false);
  });
  it("Office paid: settled defaults to the total, so nothing is payable and no token", () => {
    const p = planPurchase({ total: 5000, paidBy: "OFFICE", covered: false, contractId: null, tokenType: "A" }, TODAY);
    expect(p).toMatchObject({ ok: true, settled: 5000, payable: 0, createEntry: true, token: null });
  });
  it("Contractor paid: settled 0, payable = total, token goes to Vendor / Contractor today", () => {
    const p = planPurchase({ total: 5000, paidBy: "CONTRACTOR", covered: false, contractId: "k1", tokenType: "B" }, TODAY);
    expect(p).toMatchObject({ ok: true, settled: 0, payable: 5000, token: { payType: "B", section: "VENDOR_CONTRACTOR", tokenDate: TODAY } });
  });
  it("Other paid with part settled: balance goes to Other / Misc; settled is clamped 0..total", () => {
    const p = planPurchase({ total: 1000, paidBy: "OTHER", covered: false, contractId: null, settled: 400, tokenType: "P" }, TODAY);
    expect(p).toMatchObject({ settled: 400, payable: 600, token: { section: "OTHER_MISC" } });
    expect(planPurchase({ total: 1000, paidBy: "OTHER", covered: false, contractId: null, settled: 5000, tokenType: null }, TODAY)).toMatchObject({ settled: 1000 });
    expect(planPurchase({ total: 1000, paidBy: "OTHER", covered: false, contractId: null, settled: -5, tokenType: null }, TODAY)).toMatchObject({ settled: 0 });
  });
  it("total must be > 0", () => {
    expect(planPurchase({ total: 0, paidBy: "OFFICE", covered: false, contractId: null, tokenType: null }, TODAY).ok).toBe(false);
  });

  it("entry: paid = total, received = settled, ref kept, approval pending, token asks only the payable", () => {
    const entry = purchaseEntryDraft({
      siteId: "s1", date: TODAY, item: "Hardware kit", categoryId: "c1", categoryText: "Civil Material", total: 5000, settled: 1500,
      paidBy: "CONTRACTOR", contractorName: "Raju", filledBy: "Mohit", note: null, proofLinks: [], ref: "OP-0007", source: "PURCHASE",
      token: { payType: "A", section: "VENDOR_CONTRACTOR", tokenDate: TODAY },
    });
    expect(entry).toMatchObject({ amountPaid: 5000, amountReceived: 1500, purchaseRef: "OP-0007", payer: "Contractor", tokenSection: "VENDOR_CONTRACTOR", contractId: null });
    expect(entry.particulars).toBe("Civil Material - Hardware kit - Raju [Contractor]");
    const live = makeEntry({ ...entry, id: "p", ticks: [], createdAt: "2026-12-07T05:00:00Z", deleted: false, tokenPaid: 0, purchaseRef: "OP-0007" });
    const day = buildTokenDay([live], TODAY, () => "Site");
    expect(day.askedTotal).toBe(3500);
  });

  it("payable = max(paid - received - tokenPaid, 0)", () => {
    expect(purchasePayable({ amountPaid: 5000, amountReceived: 1500, tokenPaid: 1000 })).toBe(2500);
    expect(purchasePayable({ amountPaid: 5000, amountReceived: 1500, tokenPaid: 9000 })).toBe(0);
  });
  it("a deleted purchase entry is out of the token (and so out of payable)", () => {
    const e = makeEntry({ purchaseRef: "OP-1", amountPaid: 5000, amountReceived: 0, payType: "A", tokenDate: TODAY, tokenSection: "OTHER_MISC", deleted: true });
    expect(buildTokenDay([e], TODAY, () => "Site").askedTotal).toBe(0);
  });
});
