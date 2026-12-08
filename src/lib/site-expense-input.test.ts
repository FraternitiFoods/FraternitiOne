import { describe, expect, it } from "vitest";
import {
  ApproverSlotInputSchema,
  CategoryInputSchema,
  OptionCreateSchema,
  optionValueFromLabel,
  parseAccountingForm,
  parseBudgetInfoForm,
  parseEntryDeskFilters,
  parseExpenseForm,
} from "./site-expense-input";

describe("site-expense-input", () => {
  it("parses a category and trims text", () => {
    const r = CategoryInputSchema.parse({ mainGroup: " 2. Interior Work ", name: " Lights ", formGroup: "NONE", isActive: "on" });
    expect(r).toEqual({ mainGroup: "2. Interior Work", name: "Lights", formGroup: "NONE", isActive: true });
  });

  it("treats a missing checkbox as inactive", () => {
    const r = CategoryInputSchema.parse({ mainGroup: "g", name: "n", formGroup: "MISTRI", isActive: null });
    expect(r.isActive).toBe(false);
  });

  it("rejects an empty name and an unknown or OTHERS form group", () => {
    expect(CategoryInputSchema.safeParse({ mainGroup: "g", name: "  ", formGroup: "NONE" }).success).toBe(false);
    expect(CategoryInputSchema.safeParse({ mainGroup: "g", name: "n", formGroup: "OTHERS" }).success).toBe(false);
  });

  it("turns an empty approver user into null", () => {
    expect(ApproverSlotInputSchema.parse({ label: "Yash", userId: "", isActive: "on" }).userId).toBeNull();
    expect(ApproverSlotInputSchema.parse({ label: "Yash", userId: "u1", isActive: "on" }).userId).toBe("u1");
  });

  it("rejects an unknown option kind", () => {
    expect(OptionCreateSchema.safeParse({ kind: "NOPE", label: "x" }).success).toBe(false);
  });

  it("builds an option code from a label", () => {
    expect(optionValueFromLabel("Cash at site")).toBe("CASH_AT_SITE");
    expect(optionValueFromLabel("  --UPI/QR-- ")).toBe("UPI_QR");
    expect(optionValueFromLabel("   ")).toBeNull();
    expect(optionValueFromLabel("???")).toBeNull();
  });
});


const TODAY = "2026-12-07";
const FILE = [{ storageKey: "site-expense/bills/u1/a.jpg", fileName: "bill.jpg", mimeType: "image/jpeg", size: 1234 }];
const validForm = () => ({
  siteId: "s1",
  expenseDate: "",
  filledBy: "  Ramesh ",
  formGroup: "MATERIAL",
  categoryId: "c1",
  customCategoryName: "",
  travelRoute: "",
  payer: "SITE_SUPERVISOR",
  modeOfPayment: "UPI",
  amountPaid: "1,250.50",
  taxInvoice: "no",
  vendorBillDetails: "",
  details: "",
  files: JSON.stringify(FILE),
});

describe("parseExpenseForm (handoff section 6)", () => {
  it("accepts a valid form, defaults the date to today and parses money", () => {
    const r = parseExpenseForm(validForm(), TODAY);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.expenseDate).toBe(TODAY);
    expect(r.data.filledBy).toBe("Ramesh");
    expect(r.data.amountPaid).toBe(1250.5);
    expect(r.data.taxInvoice).toBe(false);
    expect(r.data.vendorBillDetails).toBeNull();
  });

  it("blocks a submit with no bill photo", () => {
    const none = parseExpenseForm({ ...validForm(), files: "[]" }, TODAY);
    expect(none.success).toBe(false);
    if (!none.success) expect(none.error.issues[0].message).toMatch(/bill photo/);
    expect(parseExpenseForm({ ...validForm(), files: "not json" }, TODAY).success).toBe(false);
    const missing = { ...validForm() } as Record<string, unknown>;
    delete missing.files;
    expect(parseExpenseForm(missing, TODAY).success).toBe(false);
  });

  it("rejects a non-image bill", () => {
    const pdf = [{ ...FILE[0], mimeType: "application/pdf" }];
    expect(parseExpenseForm({ ...validForm(), files: JSON.stringify(pdf) }, TODAY).success).toBe(false);
  });

  it("amount must be > 0 and sane", () => {
    for (const amountPaid of ["0", "", "abc", "-5", "999999999"]) {
      expect(parseExpenseForm({ ...validForm(), amountPaid }, TODAY).success, amountPaid).toBe(false);
    }
  });

  it("rejects future and far-past dates", () => {
    expect(parseExpenseForm({ ...validForm(), expenseDate: "2026-12-08" }, TODAY).success).toBe(false);
    expect(parseExpenseForm({ ...validForm(), expenseDate: "2055-01-01" }, TODAY).success).toBe(false);
    expect(parseExpenseForm({ ...validForm(), expenseDate: "2026-12-01" }, TODAY).success).toBe(true);
  });

  it("Others needs a typed name and carries no category; other kinds need a category", () => {
    const others = parseExpenseForm({ ...validForm(), formGroup: "OTHERS", categoryId: "c1", customCategoryName: "Tea" }, TODAY);
    expect(others.success).toBe(true);
    if (others.success) {
      expect(others.data.categoryId).toBeNull();
      expect(others.data.customCategoryName).toBe("Tea");
    }
    expect(parseExpenseForm({ ...validForm(), formGroup: "OTHERS", categoryId: "", customCategoryName: "" }, TODAY).success).toBe(false);
    expect(parseExpenseForm({ ...validForm(), categoryId: "" }, TODAY).success).toBe(false);
  });

  it("keeps the travel route only for Travel", () => {
    const travel = parseExpenseForm({ ...validForm(), formGroup: "TRAVEL", travelRoute: "Indore to Ujjain" }, TODAY);
    expect(travel.success && travel.data.travelRoute).toBe("Indore to Ujjain");
    const material = parseExpenseForm({ ...validForm(), travelRoute: "Indore to Ujjain" }, TODAY);
    expect(material.success && material.data.travelRoute).toBeNull();
  });

  it("requires a tax invoice answer", () => {
    expect(parseExpenseForm({ ...validForm(), taxInvoice: "" }, TODAY).success).toBe(false);
    const yes = parseExpenseForm({ ...validForm(), taxInvoice: "yes" }, TODAY);
    expect(yes.success && yes.data.taxInvoice).toBe(true);
  });
});

describe("parseAccountingForm", () => {
  it("turns empty fields into null and parses Received", () => {
    const r = parseAccountingForm({ amountReceived: "1,000", budgetCategoryId: "", payType: "A", tokenDate: "2026-12-08", tokenSection: "", contractId: "" }, TODAY);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual({ amountReceived: 1000, budgetCategoryId: null, payType: "A", tokenDate: "2026-12-08", tokenSection: null, contractId: null });
    }
  });

  it("rejects a bad Received or token date", () => {
    expect(parseAccountingForm({ amountReceived: "abc" }, TODAY).success).toBe(false);
    expect(parseAccountingForm({ tokenDate: "2030-01-01" }, TODAY).success).toBe(false);
  });
});

describe("parseEntryDeskFilters", () => {
  it("reads valid params and ignores junk", () => {
    const f = parseEntryDeskFilters({ from: "2026-12-01", to: "bad", site: "s1", approval: "PARTLY", photo: "no", noTax: "1", page: "3" });
    expect(f).toMatchObject({ from: "2026-12-01", to: null, siteId: "s1", approval: "PARTLY", photo: "no", noTaxInvoice: true, page: 3 });
    const none = parseEntryDeskFilters({ approval: "WHATEVER", page: "-4" });
    expect(none.approval).toBeNull();
    expect(none.page).toBe(1);
  });
});

describe("parseBudgetInfoForm", () => {
  it("accepts a full form and an empty one", () => {
    const full = parseBudgetInfoForm({ projectName: " Indore ", startDate: "2026-01-05", endDate: "2026-03-01", location: "Vijay Nagar", managerName: "Ravi", areaSqft: "1,250.5" });
    expect(full.success && full.data).toEqual({ projectName: "Indore", startDate: "2026-01-05", endDate: "2026-03-01", location: "Vijay Nagar", managerName: "Ravi", areaSqft: 1250.5 });
    const empty = parseBudgetInfoForm({ projectName: "", startDate: "", endDate: "", location: "", managerName: "", areaSqft: "" });
    expect(empty.success && empty.data).toEqual({ projectName: null, startDate: null, endDate: null, location: null, managerName: null, areaSqft: null });
  });

  it("rejects an end before the start, a bad date and a bad area", () => {
    expect(parseBudgetInfoForm({ startDate: "2026-03-01", endDate: "2026-01-01" }).success).toBe(false);
    expect(parseBudgetInfoForm({ startDate: "2026-02-31" }).success).toBe(false);
    for (const areaSqft of ["0", "abc", "-3", "99999999"]) {
      expect(parseBudgetInfoForm({ areaSqft }).success, areaSqft).toBe(false);
    }
  });
});
