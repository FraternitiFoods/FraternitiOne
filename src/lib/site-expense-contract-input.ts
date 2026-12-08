import { z } from "zod";
import { MAX_CONTRACT_PRICE } from "./site-expense-contract-calc";
import { parseAmount, todayInIst, validateExpenseDate } from "./site-expense-calc";

/** Contract form (handoff section 10). Pure: shared by the Server Action and the tests. */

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

export function parseContractForm(raw: Record<string, unknown>, today: string = todayInIst()) {
  return z
    .object({
      date: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? v : today)),
      siteId: text(60, "Site"),
      contractorName: z
        .string({ error: "Contractor is required." })
        .trim()
        .min(1, "Contractor is required.")
        .max(120, "Contractor is too long (max 120 characters)."),
      scope: z
        .string({ error: "Scope of work is required." })
        .trim()
        .min(1, "Scope of work is required.")
        .max(1000, "Scope of work is too long (max 1000 characters)."),
      agreedPrice: z.string({ error: "Enter the agreed price." }),
      letterKey: text(300, "Letter"),
      letterName: text(200, "Letter name"),
      letterMime: text(100, "Letter type"),
      letterSize: z
        .string()
        .trim()
        .nullish()
        .transform((v) => (v ? Number(v) : null)),
      removeLetter: checkbox,
    })
    .superRefine((v, ctx) => {
      const dateError = validateExpenseDate(v.date, today);
      if (dateError) ctx.addIssue({ code: "custom", path: ["date"], message: dateError });

      const price = parseAmount(v.agreedPrice);
      if (price === null) ctx.addIssue({ code: "custom", path: ["agreedPrice"], message: "Agreed price must be a number (up to 2 decimals)." });
      else if (price <= 0) ctx.addIssue({ code: "custom", path: ["agreedPrice"], message: "Agreed price must be more than zero." });
      else if (price > MAX_CONTRACT_PRICE) ctx.addIssue({ code: "custom", path: ["agreedPrice"], message: "Agreed price looks too large. Please check it." });

      const letterParts = [v.letterKey, v.letterName, v.letterMime, v.letterSize].filter((x) => x !== null).length;
      if (letterParts !== 0 && letterParts !== 4) ctx.addIssue({ code: "custom", path: ["letterKey"], message: "The signed letter didn't upload properly. Please add it again." });
      if (letterParts === 4 && !(Number.isInteger(v.letterSize) && (v.letterSize as number) > 0)) {
        ctx.addIssue({ code: "custom", path: ["letterSize"], message: "The signed letter didn't upload properly. Please add it again." });
      }
    })
    .transform((v) => ({
      date: v.date,
      siteId: v.siteId,
      contractorName: v.contractorName,
      scope: v.scope,
      agreedPrice: parseAmount(v.agreedPrice) as number,
      letter:
        v.letterKey && v.letterName && v.letterMime && v.letterSize
          ? { storageKey: v.letterKey, fileName: v.letterName, mimeType: v.letterMime, size: v.letterSize }
          : null,
      removeLetter: v.removeLetter,
    }))
    .safeParse(raw);
}
