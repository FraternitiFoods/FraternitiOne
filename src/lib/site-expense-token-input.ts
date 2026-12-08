import { z } from "zod";
import { MAX_EXPENSE_AMOUNT, isValidIsoDate, parseAmount, todayInIst, validateTokenDate } from "./site-expense-calc";
import { PAY_COLS, emptyAmounts, type Amounts, type PayCol } from "./site-expense-token-calc";

/** Form input for the Token page. Pure: shared by the Server Actions and the tests. */

const GIVEN_PREFIX = "given:";

/** `given:<e|l>:<id>:<A|B|P>` -> the row key `e:<id>` / `l:<id>` and the column. */
export function givenFieldName(rowKey: string, col: PayCol): string {
  return `${GIVEN_PREFIX}${rowKey}:${col}`;
}

/**
 * Reads every Given input of the page. Blank = 0. Returns the amounts per row
 * (all three columns), or the first error.
 */
export function parseGivenFields(
  raw: Record<string, unknown>
): { ok: true; rows: Map<string, Amounts> } | { ok: false; error: string } {
  const rows = new Map<string, Amounts>();
  for (const [name, value] of Object.entries(raw)) {
    if (!name.startsWith(GIVEN_PREFIX)) continue;
    const parts = name.slice(GIVEN_PREFIX.length).split(":"); // [kind, id, col]
    if (parts.length !== 3) return { ok: false, error: "Invalid input." };
    const [kind, id, col] = parts;
    if ((kind !== "e" && kind !== "l") || !id || !(PAY_COLS as readonly string[]).includes(col)) {
      return { ok: false, error: "Invalid input." };
    }
    const text = typeof value === "string" ? value.trim() : "";
    let amount = 0;
    if (text !== "") {
      const n = parseAmount(text);
      if (n === null) return { ok: false, error: "Given amounts must be numbers (up to 2 decimals)." };
      if (n > MAX_EXPENSE_AMOUNT) return { ok: false, error: "A given amount looks too large. Please check it." };
      amount = n;
    }
    const key = `${kind}:${id}`;
    const row = rows.get(key) ?? emptyAmounts();
    row[col as PayCol] = amount;
    rows.set(key, row);
  }
  return { ok: true, rows };
}

const requestedField = (label: string) =>
  z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : ""))
    .refine((v) => v === "" || parseAmount(v) !== null, `${label} must be a number (up to 2 decimals).`)
    .refine((v) => v === "" || (parseAmount(v) as number) <= MAX_EXPENSE_AMOUNT, `${label} looks too large.`)
    .transform((v) => (v === "" ? 0 : (parseAmount(v) as number)));

/** A vendor / misc line typed on the Token page (handoff section 11): date, location, particulars, requested A/B/P. */
export function parseTokenLineForm(raw: Record<string, unknown>, tokenDate: string, today: string = todayInIst()) {
  return z
    .object({
      lineDate: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : tokenDate)),
      location: z
        .string()
        .trim()
        .max(120, "Location is too long (max 120 characters).")
        .nullish()
        .transform((v) => (v ? v : null)),
      particulars: z
        .string({ error: "Particulars is required." })
        .trim()
        .min(1, "Particulars is required.")
        .max(200, "Particulars is too long (max 200 characters)."),
      requestedA: requestedField("Requested (first column)"),
      requestedB: requestedField("Requested (second column)"),
      requestedP: requestedField("Requested (third column)"),
    })
    .superRefine((v, ctx) => {
      if (!isValidIsoDate(v.lineDate) || validateTokenDate(v.lineDate, today)) {
        ctx.addIssue({ code: "custom", path: ["lineDate"], message: "Enter a valid date." });
      }
      if (v.requestedA + v.requestedB + v.requestedP <= 0) {
        ctx.addIssue({ code: "custom", path: ["requestedA"], message: "Enter a requested amount in at least one column." });
      }
    })
    .safeParse(raw);
}

/** The `?date=` of the Token page: a valid, sensible date, else today (India time). */
export function parseTokenDate(value: string | string[] | undefined, today: string = todayInIst()): string {
  const v = Array.isArray(value) ? value[0] : value;
  if (v && isValidIsoDate(v) && validateTokenDate(v, today) === null) return v;
  return today;
}
