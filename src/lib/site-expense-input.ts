import { z } from "zod";
import {
  MAX_BILL_FILES,
  validateExpenseFile,
} from "./site-expense-files-rules";
import {
  isValidIsoDate,
  parseAmount,
  validateAmountPaid,
  validateExpenseDate,
  validateTokenDate,
  todayInIst,
} from "./site-expense-calc";


/** Form input for Site Expense Settings. Pure (no DB, no server-only) so actions and tests share it. */

const FORM_GROUPS = ["MISTRI", "MATERIAL", "TRAVEL", "NONE"] as const;
const OPTION_KINDS = ["PAYER", "MODE", "PAY_TYPE", "TOKEN_SECTION"] as const;

const requiredText = (label: string, max = 120) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} is too long (max ${max} characters).`);

/** A checkbox sends "on" when ticked and nothing when not. */
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("false"), z.null(), z.undefined()])
  .transform((v) => v === "on" || v === "true");

export const CategoryInputSchema = z.object({
  mainGroup: requiredText("Group"),
  name: requiredText("Name"),
  // OTHERS is a per-expense choice, never a category setting.
  formGroup: z.enum(FORM_GROUPS, { error: "Choose where this shows on the form." }),
  isActive: checkbox,
});
export type CategoryInput = z.infer<typeof CategoryInputSchema>;

export const ApproverSlotInputSchema = z.object({
  label: requiredText("Label", 40),
  /** Empty string = no user linked yet. */
  userId: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  isActive: checkbox,
});
export type ApproverSlotInput = z.infer<typeof ApproverSlotInputSchema>;

export const OptionUpdateSchema = z.object({
  label: requiredText("Label", 60),
  isActive: checkbox,
});

export const OptionCreateSchema = z.object({
  kind: z.enum(OPTION_KINDS),
  label: requiredText("Label", 60),
});

export const SiteAccessSchema = z.object({
  userId: requiredText("User", 60),
  siteId: requiredText("Site", 60),
});

/** Stable code for a new option, derived from its label: "Cash at site" -> "CASH_AT_SITE". Null if nothing usable is left. */
export function optionValueFromLabel(label: string): string | null {
  const value = label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return value ? value.slice(0, 40) : null;
}

// ---------------------------------------------------------------------------
// Phase 2: New Expense form, accounting edits, Entry Desk filters.
// ---------------------------------------------------------------------------
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (max ${max} characters).`)
    .nullish()
    .transform((v) => (v ? v : null));

/** One already-uploaded bill photo, as the browser reports it after the direct upload. */
const UploadedFileSchema = z.object({
  storageKey: z.string().min(1),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().min(1),
  size: z.number().int().positive(),
});
export type UploadedFile = z.infer<typeof UploadedFileSchema>;

/** The hidden `files` field is a JSON array; bad JSON is a normal validation error, not a crash. */
const filesField = z
  .string({ error: "Add at least one bill photo." })
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Add at least one bill photo." });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(UploadedFileSchema)
      .min(1, "Add at least one bill photo.")
      .max(MAX_BILL_FILES, `At most ${MAX_BILL_FILES} bill photos.`)
  );

const FORM_GROUPS_CHOICE = ["MISTRI", "MATERIAL", "TRAVEL", "OTHERS"] as const;

/**
 * New Expense form (handoff section 6). `today` is injectable for tests.
 * DB-dependent checks (site access, category / payer / mode exist and are
 * active) happen in the Server Action.
 */
export function parseExpenseForm(raw: Record<string, unknown>, today: string = todayInIst()) {
  const base = z
    .object({
      siteId: requiredText("Site", 60),
      expenseDate: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : today)),
      filledBy: requiredText("Your name", 80),
      formGroup: z.enum(FORM_GROUPS_CHOICE, { error: "Choose what kind of spend this is." }),
      categoryId: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : null)),
      customCategoryName: optionalText(80, "Category name"),
      travelRoute: optionalText(120, "Route"),
      payer: requiredText("Who paid", 60),
      modeOfPayment: requiredText("Mode of payment", 60),
      amountPaid: z.string({ error: "Enter the amount." }),
      taxInvoice: z.enum(["yes", "no"], { error: "Say whether there is a tax invoice." }),
      vendorBillDetails: optionalText(300, "Vendor / bill details"),
      details: optionalText(1000, "Details"),
      files: filesField,
    })
    .superRefine((v, ctx) => {
      const dateError = validateExpenseDate(v.expenseDate, today);
      if (dateError) ctx.addIssue({ code: "custom", path: ["expenseDate"], message: dateError });

      const amountError = validateAmountPaid(parseAmount(v.amountPaid));
      if (amountError) ctx.addIssue({ code: "custom", path: ["amountPaid"], message: amountError });

      if (v.formGroup === "OTHERS") {
        if (!v.customCategoryName) {
          ctx.addIssue({ code: "custom", path: ["customCategoryName"], message: "Type your category name." });
        }
      } else if (!v.categoryId) {
        ctx.addIssue({ code: "custom", path: ["categoryId"], message: "Choose the item." });
      }

      for (const file of v.files) {
        const check = validateExpenseFile({ kind: "BILL", mimeType: file.mimeType, sizeBytes: file.size });
        if (!check.ok) ctx.addIssue({ code: "custom", path: ["files"], message: check.error });
      }
    })
    .transform((v) => ({
      ...v,
      amountPaid: parseAmount(v.amountPaid) as number,
      taxInvoice: v.taxInvoice === "yes",
      // "Others" carries a typed name, every other kind carries a category.
      categoryId: v.formGroup === "OTHERS" ? null : v.categoryId,
      customCategoryName: v.formGroup === "OTHERS" ? v.customCategoryName : null,
      travelRoute: v.formGroup === "TRAVEL" ? v.travelRoute : null,
    }));
  return base.safeParse(raw);
}

/** Accounts' edits in the Entry Desk (handoff section 7). Empty string = clear the field. */
export function parseAccountingForm(raw: Record<string, unknown>, today: string = todayInIst()) {
  const emptyToNull = z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : null));
  return z
    .object({
      amountReceived: emptyToNull,
      budgetCategoryId: emptyToNull,
      payType: emptyToNull,
      tokenDate: emptyToNull,
      tokenSection: emptyToNull,
      contractId: emptyToNull,
    })
    .superRefine((v, ctx) => {
      if (v.tokenDate) {
        const err = validateTokenDate(v.tokenDate, today);
        if (err) ctx.addIssue({ code: "custom", path: ["tokenDate"], message: err });
      }
      if (v.amountReceived !== null) {
        const n = parseAmount(v.amountReceived);
        if (n === null) ctx.addIssue({ code: "custom", path: ["amountReceived"], message: "Received must be a number (up to 2 decimals)." });
      }
    })
    .transform((v) => ({
      ...v,
      amountReceived: v.amountReceived === null ? null : (parseAmount(v.amountReceived) as number),
    }))
    .safeParse(raw);
}

export const ENTRY_DESK_PAGE_SIZE = 50;

export type EntryDeskFilters = {
  from: string | null;
  to: string | null;
  siteId: string | null;
  payer: string | null;
  approval: "PENDING" | "PARTLY" | "FULL" | null;
  categoryId: string | null;
  photo: "yes" | "no" | null;
  noTaxInvoice: boolean;
  page: number;
};

function one(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  const t = v?.trim();
  return t ? t : null;
}

/** URL search params -> filters. Unknown / malformed values are dropped, never thrown. */
export function parseEntryDeskFilters(params: Record<string, string | string[] | undefined>): EntryDeskFilters {
  const isoOrNull = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const approval = one(params.approval);
  const photo = one(params.photo);
  const page = Number.parseInt(one(params.page) ?? "1", 10);
  return {
    from: isoOrNull(one(params.from)),
    to: isoOrNull(one(params.to)),
    siteId: one(params.site),
    payer: one(params.payer),
    approval: approval === "PENDING" || approval === "PARTLY" || approval === "FULL" ? approval : null,
    categoryId: one(params.category),
    photo: photo === "yes" || photo === "no" ? photo : null,
    noTaxInvoice: one(params.noTax) === "1",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

// ---------------------------------------------------------------------------
// Phase 3: site budget project info.
// ---------------------------------------------------------------------------

export const MAX_AREA_SQFT = 10_000_000;

/** Project info on the Budget tab (handoff section 8). Every field is optional; empty clears it. */
export function parseBudgetInfoForm(raw: Record<string, unknown>) {
  const text = (max: number, label: string) => optionalText(max, label);
  const date = (label: string) =>
    z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || (isValidIsoDate(v) && v >= "2000-01-01" && v <= "2100-12-31"), `${label} is not a valid date.`);
  return z
    .object({
      projectName: text(120, "Project name"),
      startDate: date("Start date"),
      endDate: date("End date"),
      location: text(120, "Location"),
      managerName: text(80, "Project / site manager"),
      areaSqft: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : null)),
    })
    .superRefine((v, ctx) => {
      if (v.startDate && v.endDate && v.endDate < v.startDate) {
        ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date can't be before the start date." });
      }
      if (v.areaSqft !== null) {
        const n = parseAmount(v.areaSqft);
        if (n === null || n <= 0 || n > MAX_AREA_SQFT) {
          ctx.addIssue({ code: "custom", path: ["areaSqft"], message: "Area must be a positive number (sq ft)." });
        }
      }
    })
    .transform((v) => ({ ...v, areaSqft: v.areaSqft === null ? null : (parseAmount(v.areaSqft) as number) }))
    .safeParse(raw);
}
