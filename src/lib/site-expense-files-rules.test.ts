import { describe, expect, it } from "vitest";
import {
  billKeyBelongsTo,
  extensionForMime,
  letterKeyBelongsTo,
  proofKeyBelongsTo,
  validateExpenseFile,
} from "./site-expense-files-rules";

describe("expense file rules", () => {
  it("bills are photos only; proof may also be a PDF", () => {
    expect(validateExpenseFile({ kind: "BILL", mimeType: "image/jpeg", sizeBytes: 1000 }).ok).toBe(true);
    expect(validateExpenseFile({ kind: "BILL", mimeType: "application/pdf", sizeBytes: 1000 }).ok).toBe(false);
    expect(validateExpenseFile({ kind: "PROOF", mimeType: "application/pdf", sizeBytes: 1000 }).ok).toBe(true);
    expect(validateExpenseFile({ kind: "PROOF", mimeType: "video/mp4", sizeBytes: 1000 }).ok).toBe(false);
  });

  it("rejects empty, oversize and fractional sizes", () => {
    expect(validateExpenseFile({ kind: "BILL", mimeType: "image/png", sizeBytes: 0 }).ok).toBe(false);
    expect(validateExpenseFile({ kind: "BILL", mimeType: "image/png", sizeBytes: 15 * 1024 * 1024 }).ok).toBe(true);
    expect(validateExpenseFile({ kind: "BILL", mimeType: "image/png", sizeBytes: 15 * 1024 * 1024 + 1 }).ok).toBe(false);
    expect(validateExpenseFile({ kind: "BILL", mimeType: "image/png", sizeBytes: 10.5 }).ok).toBe(false);
  });

  it("extension comes from the MIME type", () => {
    expect(extensionForMime("image/jpeg")).toBe("jpg");
    expect(extensionForMime("application/pdf")).toBe("pdf");
    expect(extensionForMime("text/html")).toBe("bin");
  });

  it("a bill key can be attached only by the user whose id is in it", () => {
    expect(billKeyBelongsTo("site-expense/bills/u1/abc-123.jpg", "u1")).toBe(true);
    expect(billKeyBelongsTo("site-expense/bills/u1/abc-123.jpg", "u2")).toBe(false);
    expect(billKeyBelongsTo("site-expense/bills/u1/../x.jpg", "u1")).toBe(false);
    expect(billKeyBelongsTo("site-tracker/s/st/x.jpg", "u1")).toBe(false);
  });

  it("a proof key must carry the expense id", () => {
    expect(proofKeyBelongsTo("site-expense/proofs/e1/abc.png", "e1")).toBe(true);
    expect(proofKeyBelongsTo("site-expense/proofs/e1/abc.png", "e2")).toBe(false);
    expect(proofKeyBelongsTo("site-expense/bills/e1/abc.png", "e1")).toBe(false);
  });
});

describe("contract letter rules", () => {
  it("a signed letter may be a PDF or a photo, not anything else", () => {
    expect(validateExpenseFile({ kind: "LETTER", mimeType: "application/pdf", sizeBytes: 1000 }).ok).toBe(true);
    expect(validateExpenseFile({ kind: "LETTER", mimeType: "image/png", sizeBytes: 1000 }).ok).toBe(true);
    expect(validateExpenseFile({ kind: "LETTER", mimeType: "text/html", sizeBytes: 1000 }).ok).toBe(false);
  });

  it("a letter key can be attached only by the user whose id is in it", () => {
    expect(letterKeyBelongsTo("site-expense/letters/u1/abc.pdf", "u1")).toBe(true);
    expect(letterKeyBelongsTo("site-expense/letters/u1/abc.pdf", "u2")).toBe(false);
    expect(letterKeyBelongsTo("site-expense/bills/u1/abc.jpg", "u1")).toBe(false);
  });
});

