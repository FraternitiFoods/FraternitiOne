import { z } from "zod";
import { parseAmount, todayInIst, validateExpenseDate } from "./site-expense-calc";

/** Godown forms (handoff section 11). Pure: shared by the Server Actions and the tests. */

export const MAX_STOCK_QTY = 10_000_000;
export const MAX_STOCK_RATE = 10_000_000;

const text = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} is too long (max ${max} characters).`)
    .nullish()
    .transform((v) => (v ? v : null));

/** A ticked checkbox sends "on"; an unticked one is simply missing from the form data. */
const checkbox = z
  .string()
  .nullish()
  .transform((v) => v === "on" || v === "true");

const required = (label: string, max: number) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} is too long (max ${max} characters).`);

/** A positive number with at most 2 decimals, up to `max`. */
const positive = (label: string, max: number) =>
  z
    .string({ error: `${label} is required.` })
    .superRefine((v, ctx) => {
      const n = parseAmount(v);
      if (n === null) ctx.addIssue({ code: "custom", message: `${label} must be a number (up to 2 decimals).` });
      else if (n <= 0) ctx.addIssue({ code: "custom", message: `${label} must be more than zero.` });
      else if (n > max) ctx.addIssue({ code: "custom", message: `${label} looks too large. Please check it.` });
    })
    .transform((v) => parseAmount(v) as number);

const dateField = (today: string) =>
  z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : today))
    .superRefine((v, ctx) => {
      const err = validateExpenseDate(v, today);
      if (err) ctx.addIssue({ code: "custom", message: err });
    });

export function parseStockItemForm(raw: Record<string, unknown>) {
  return z
    .object({
      name: required("Item name", 80),
      unit: required("Unit", 20),
      minStock: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : "0"))
        .superRefine((v, ctx) => {
          const n = parseAmount(v);
          if (n === null || n > MAX_STOCK_QTY) ctx.addIssue({ code: "custom", message: "Minimum stock must be a number (up to 2 decimals)." });
        })
        .transform((v) => parseAmount(v) as number),
      isActive: checkbox,
    })
    .safeParse(raw);
}

export function parseStockInForm(raw: Record<string, unknown>, today: string = todayInIst()) {
  return z
    .object({
      date: dateField(today),
      itemId: required("Item", 60),
      qty: positive("Quantity", MAX_STOCK_QTY),
      rate: positive("Rate", MAX_STOCK_RATE),
      vendor: text(120, "Vendor"),
      billNo: text(60, "Bill / PO no."),
      remark: text(300, "Remark"),
    })
    .safeParse(raw);
}

export function parseStockOutForm(raw: Record<string, unknown>, today: string = todayInIst()) {
  return z
    .object({
      date: dateField(today),
      itemId: required("Item", 60),
      qty: positive("Quantity", MAX_STOCK_QTY),
      siteId: required("Site", 60),
      challanOrReceiver: text(120, "Challan / receiver"),
      remark: text(300, "Remark"),
    })
    .safeParse(raw);
}
