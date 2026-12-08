import "server-only";

import { db } from "@/lib/db";
import { dbDateToIso, isoToDbDate } from "@/lib/site-expense-calc";
import {
  PAY_COLS,
  TOKEN_SECTIONS,
  buildToken,
  normalizeSection,
  requestedFromExpense,
  type PayCol,
  type TokenRow,
  type TokenSection,
} from "@/lib/site-expense-token-calc";

const DEFAULT_SECTION_LABELS: Record<TokenSection, string> = {
  SITE: "Site",
  VENDOR_CONTRACTORS: "Vendor / Contractors",
  OTHER_MISC: "Other / Misc",
};

/**
 * One day's Token (handoff section 11). Rows come from two places and nowhere
 * else: Expenses (not deleted) that carry a Pay Type AND this Token date, and
 * the manual lines typed on this day's token. Pay Type and section labels are
 * read from the configurable option lists, never hard-coded.
 */
export async function getToken(date: string) {
  const day = isoToDbDate(date);
  const [expenses, lines, options, missingPayType] = await Promise.all([
    db.expense.findMany({
      where: { deletedAt: null, tokenDate: day, payType: { in: [...PAY_COLS] } },
      select: {
        id: true,
        siteId: true,
        site: { select: { name: true } },
        filledBy: true,
        expenseDate: true,
        particulars: true,
        travelRoute: true,
        tokenSection: true,
        payType: true,
        amountPaid: true,
        tokenGivenA: true,
        tokenGivenB: true,
        tokenGivenP: true,
      },
      orderBy: [{ enteredAt: "asc" }, { id: "asc" }],
    }),
    db.expenseTokenLine.findMany({
      where: { token: { date: day } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    db.expenseOption.findMany({ where: { kind: { in: ["PAY_TYPE", "TOKEN_SECTION"] } }, select: { kind: true, value: true, label: true } }),
    // Entries for this day that have no Pay Type yet: they cannot be placed in a column, so they are not on the token.
    db.expense.count({ where: { deletedAt: null, tokenDate: day, payType: null } }),
  ]);

  const expenseRows: TokenRow[] = expenses.map((e) => ({
    key: `e:${e.id}`,
    kind: "EXPENSE",
    id: e.id,
    section: normalizeSection(e.tokenSection),
    siteId: e.siteId,
    siteName: e.site.name,
    filledBy: e.filledBy,
    date: dbDateToIso(e.expenseDate),
    location: null,
    particulars: e.travelRoute ? `${e.particulars} (${e.travelRoute})` : e.particulars,
    requested: requestedFromExpense(e.payType, Number(e.amountPaid)),
    given: { A: Number(e.tokenGivenA), B: Number(e.tokenGivenB), P: Number(e.tokenGivenP) },
  }));

  const lineRows: TokenRow[] = lines.map((l) => ({
    key: `l:${l.id}`,
    kind: "LINE",
    id: l.id,
    // Only the two manual sections exist for lines; anything else would be a data error, so keep it visible under Other / Misc.
    section: l.section === "VENDOR_CONTRACTORS" ? "VENDOR_CONTRACTORS" : "OTHER_MISC",
    siteId: null,
    siteName: null,
    filledBy: null,
    date: l.lineDate ? dbDateToIso(l.lineDate) : null,
    location: l.location,
    particulars: l.particulars,
    requested: { A: Number(l.requestedA), B: Number(l.requestedB), P: Number(l.requestedP) },
    given: { A: Number(l.givenA), B: Number(l.givenB), P: Number(l.givenP) },
  }));

  const payLabels = Object.fromEntries(
    PAY_COLS.map((c) => [c, options.find((o) => o.kind === "PAY_TYPE" && o.value === c)?.label ?? c])
  ) as Record<PayCol, string>;
  const sectionLabels = Object.fromEntries(
    TOKEN_SECTIONS.map((s) => [s, options.find((o) => o.kind === "TOKEN_SECTION" && o.value === s)?.label ?? DEFAULT_SECTION_LABELS[s]])
  ) as Record<TokenSection, string>;

  return { date, view: buildToken([...expenseRows, ...lineRows]), payLabels, sectionLabels, missingPayType };
}

export type TokenData = Awaited<ReturnType<typeof getToken>>;
