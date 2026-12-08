/**
 * Upload rules for Site Expense bill photos and payment proofs (pure: the
 * presign / confirm / submit paths and the browser all call the same checks).
 * Bills are photos only; payment proof may also be a PDF receipt.
 */
export type ExpenseFileKindValue = "BILL" | "PROOF" | "LETTER";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const PROOF_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;

export const MAX_EXPENSE_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_BILL_FILES = 10;
export const MAX_PROOF_FILES = 10;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** Bills are photos only; payment proof and a contract's signed letter may also be a PDF. */
export function allowedTypesFor(kind: ExpenseFileKindValue): readonly string[] {
  return kind === "BILL" ? IMAGE_TYPES : PROOF_TYPES;
}

export type ExpenseFileValidation = { ok: true } | { ok: false; error: string };

export function validateExpenseFile(params: {
  kind: ExpenseFileKindValue;
  mimeType: string;
  sizeBytes: number;
}): ExpenseFileValidation {
  if (!allowedTypesFor(params.kind).includes(params.mimeType)) {
    return {
      ok: false,
      error:
        params.kind === "BILL"
          ? "Bills must be a JPG, PNG or WebP photo."
          : params.kind === "PROOF"
            ? "Payment proof must be a JPG, PNG or WebP photo, or a PDF."
            : "The signed letter must be a PDF or a JPG, PNG or WebP photo.",
    };
  }
  if (!Number.isInteger(params.sizeBytes) || params.sizeBytes <= 0 || params.sizeBytes > MAX_EXPENSE_FILE_BYTES) {
    return { ok: false, error: "File is empty or too large (max 15 MB)." };
  }
  return { ok: true };
}

/** Extension comes from the validated MIME type, never from the client's file name. */
export function extensionForMime(mimeType: string): string {
  return EXTENSIONS[mimeType] ?? "bin";
}

/** Server-generated key shapes (site-expense-storage.ts); anything else is rejected before touching storage. */
export const BILL_KEY_PATTERN = /^site-expense\/bills\/([A-Za-z0-9_-]+)\/[A-Za-z0-9_-]+\.[a-z0-9]+$/;
export const PROOF_KEY_PATTERN = /^site-expense\/proofs\/([A-Za-z0-9_-]+)\/[A-Za-z0-9_-]+\.[a-z0-9]+$/;

/** A bill key is only attachable by the user who uploaded it (the owner id is part of the key). */
export const LETTER_KEY_PATTERN = /^site-expense\/letters\/([A-Za-z0-9_-]+)\/[A-Za-z0-9_-]+\.[a-z0-9]+$/;

/** A contract letter key is only attachable by the user who uploaded it. */
export function letterKeyBelongsTo(storageKey: string, userId: string): boolean {
  const m = LETTER_KEY_PATTERN.exec(storageKey);
  return !!m && m[1] === userId;
}

export function billKeyBelongsTo(storageKey: string, userId: string): boolean {
  const m = BILL_KEY_PATTERN.exec(storageKey);
  return !!m && m[1] === userId;
}

export function proofKeyBelongsTo(storageKey: string, expenseId: string): boolean {
  const m = PROOF_KEY_PATTERN.exec(storageKey);
  return !!m && m[1] === expenseId;
}
