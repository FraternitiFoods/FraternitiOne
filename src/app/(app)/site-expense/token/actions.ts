"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canEditSiteExpenseToken } from "@/lib/permissions";
import { isValidIsoDate, isoToDbDate, validateTokenDate, todayInIst } from "@/lib/site-expense-calc";
import { PAY_COLS, MANUAL_SECTIONS, isTokenPaid, totalOf, type Amounts } from "@/lib/site-expense-token-calc";
import { parseGivenFields, parseTokenLineForm } from "@/lib/site-expense-token-input";

export type TokenActionState = { error?: string; success?: boolean; message?: string } | undefined;

const NO_PERMISSION = "You don't have permission to do this.";

function refresh() {
  revalidatePath("/site-expense", "layout");
}

function sameAmounts(a: Amounts, b: Amounts): boolean {
  return PAY_COLS.every((c) => Math.round(a[c] * 100) === Math.round(b[c] * 100));
}

function checkDate(date: string): string | null {
  return isValidIsoDate(date) && validateTokenDate(date, todayInIst()) === null ? null : "That token date isn't valid.";
}

/**
 * Saves every Given amount on the page in one go (Accounts). Only rows whose
 * Given actually changed are written. For an entry from the Entry Desk the
 * Token Paid flag follows: true once the given total reaches what was
 * requested. One audit event lists each change as row + from + to.
 * (Last write wins if two people edit the same row at once.)
 */
export async function saveTokenGiven(date: string, _prev: TokenActionState, formData: FormData): Promise<TokenActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseToken(user)) return { error: NO_PERMISSION };
  const dateError = checkDate(date);
  if (dateError) return { error: dateError };

  const parsed = parseGivenFields(Object.fromEntries(formData.entries()));
  if (!parsed.ok) return { error: parsed.error };

  const expenseIds = [...parsed.rows.keys()].filter((k) => k.startsWith("e:")).map((k) => k.slice(2));
  const lineIds = [...parsed.rows.keys()].filter((k) => k.startsWith("l:")).map((k) => k.slice(2));
  const day = isoToDbDate(date);

  const [expenses, lines] = await Promise.all([
    db.expense.findMany({
      where: { id: { in: expenseIds }, deletedAt: null, tokenDate: day, payType: { in: [...PAY_COLS] } },
      select: {
        id: true,
        particulars: true,
        amountPaid: true,
        tokenPaid: true,
        tokenGivenA: true,
        tokenGivenB: true,
        tokenGivenP: true,
        site: { select: { name: true } },
      },
    }),
    db.expenseTokenLine.findMany({
      where: { id: { in: lineIds }, token: { date: day } },
      select: { id: true, particulars: true, givenA: true, givenB: true, givenP: true },
    }),
  ]);
  if (expenses.length !== expenseIds.length || lines.length !== lineIds.length) {
    return { error: "This token changed since you opened it (a row was removed or moved). Reload the page and try again." };
  }

  type Change = { label: string; from: Amounts; to: Amounts };
  const changes: Change[] = [];
  const expenseUpdates: { id: string; to: Amounts; paid: boolean }[] = [];
  const lineUpdates: { id: string; to: Amounts }[] = [];

  for (const e of expenses) {
    const to = parsed.rows.get(`e:${e.id}`) as Amounts;
    const from = { A: Number(e.tokenGivenA), B: Number(e.tokenGivenB), P: Number(e.tokenGivenP) };
    if (sameAmounts(from, to)) continue;
    changes.push({ label: `${e.site.name} - ${e.particulars}`, from, to });
    expenseUpdates.push({ id: e.id, to, paid: isTokenPaid(Number(e.amountPaid), totalOf(to)) });
  }
  for (const l of lines) {
    const to = parsed.rows.get(`l:${l.id}`) as Amounts;
    const from = { A: Number(l.givenA), B: Number(l.givenB), P: Number(l.givenP) };
    if (sameAmounts(from, to)) continue;
    changes.push({ label: l.particulars, from, to });
    lineUpdates.push({ id: l.id, to });
  }
  if (changes.length === 0) return { success: true, message: "Nothing changed." };

  await db.$transaction(
    async (tx) => {
      for (const u of expenseUpdates) {
        await tx.expense.update({
          where: { id: u.id },
          data: { tokenGivenA: u.to.A, tokenGivenB: u.to.B, tokenGivenP: u.to.P, tokenPaid: u.paid },
        });
      }
      for (const u of lineUpdates) {
        await tx.expenseTokenLine.update({ where: { id: u.id }, data: { givenA: u.to.A, givenB: u.to.B, givenP: u.to.P } });
      }
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseToken",
        entityId: date,
        action: "UPDATE",
        oldValue: { changes: changes.map((c) => ({ row: c.label, given: c.from })) },
        newValue: { changes: changes.map((c) => ({ row: c.label, given: c.to })) },
        reference: `Given amounts on the token for ${date} (${changes.length} ${changes.length === 1 ? "row" : "rows"})`,
      });
    },
    { timeout: 30_000, maxWait: 10_000 }
  );

  refresh();
  return { success: true, message: `Saved ${changes.length} ${changes.length === 1 ? "row" : "rows"}.` };
}

/** Adds (lineId = null) or edits one vendor / misc line: date, location, particulars, requested A/B/P. Given is saved with the rest of the page. */
export async function saveTokenLine(
  date: string,
  lineId: string | null,
  section: string,
  _prev: TokenActionState,
  formData: FormData
): Promise<TokenActionState> {
  const user = await requireUser();
  if (!canEditSiteExpenseToken(user)) return { error: NO_PERMISSION };
  const dateError = checkDate(date);
  if (dateError) return { error: dateError };

  const parsed = parseTokenLineForm(Object.fromEntries(formData.entries()), date);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;
  const day = isoToDbDate(date);

  const row = {
    lineDate: isoToDbDate(data.lineDate),
    location: data.location,
    particulars: data.particulars,
    requestedA: data.requestedA,
    requestedB: data.requestedB,
    requestedP: data.requestedP,
  };

  if (lineId === null) {
    if (!(MANUAL_SECTIONS as readonly string[]).includes(section)) return { error: "Lines can only be added to Vendor / Contractors or Other / Misc." };
    await db.$transaction(async (tx) => {
      // The day's token row is created the first time a line is added; a second person doing the same is a no-op.
      await tx.expenseToken.createMany({ data: [{ date: day }], skipDuplicates: true });
      const token = await tx.expenseToken.findUniqueOrThrow({ where: { date: day }, select: { id: true } });
      const last = await tx.expenseTokenLine.aggregate({ where: { tokenId: token.id }, _max: { sortOrder: true } });
      const created = await tx.expenseTokenLine.create({
        data: { tokenId: token.id, section, ...row, sortOrder: (last._max.sortOrder ?? 0) + 1 },
        select: { id: true },
      });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseTokenLine",
        entityId: created.id,
        action: "CREATE",
        newValue: { section, ...data },
        reference: `Token line "${data.particulars}" for ${date}`,
      });
    });
  } else {
    const existing = await db.expenseTokenLine.findFirst({
      where: { id: lineId, token: { date: day } },
      select: { particulars: true, location: true, lineDate: true, requestedA: true, requestedB: true, requestedP: true },
    });
    if (!existing) return { error: "That line no longer exists. Reload the page." };
    await db.$transaction(async (tx) => {
      await tx.expenseTokenLine.update({ where: { id: lineId }, data: row });
      await writeAuditEvent(tx, {
        actor: user,
        entityType: "ExpenseTokenLine",
        entityId: lineId,
        action: "UPDATE",
        oldValue: {
          particulars: existing.particulars,
          location: existing.location,
          requested: [Number(existing.requestedA), Number(existing.requestedB), Number(existing.requestedP)],
        },
        newValue: { particulars: data.particulars, location: data.location, requested: [data.requestedA, data.requestedB, data.requestedP] },
        reference: `Token line "${data.particulars}" for ${date}`,
      });
    });
  }

  refresh();
  return { success: true };
}

export async function deleteTokenLine(lineId: string): Promise<{ error?: string; success?: boolean }> {
  const user = await requireUser();
  if (!canEditSiteExpenseToken(user)) return { error: NO_PERMISSION };

  const line = await db.expenseTokenLine.findUnique({
    where: { id: lineId },
    select: { particulars: true, section: true, requestedA: true, requestedB: true, requestedP: true, token: { select: { date: true } } },
  });
  if (!line) return { success: true }; // already gone

  await db.$transaction(async (tx) => {
    await tx.expenseTokenLine.delete({ where: { id: lineId } });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "ExpenseTokenLine",
      entityId: lineId,
      action: "DELETE",
      oldValue: {
        section: line.section,
        particulars: line.particulars,
        requested: [Number(line.requestedA), Number(line.requestedB), Number(line.requestedP)],
      },
      reference: `Token line "${line.particulars}" for ${line.token.date.toISOString().slice(0, 10)}`,
    });
  });

  refresh();
  return { success: true };
}
