"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireOfferLetterActor } from "@/lib/offer-letter/access";
import { isoToDate } from "@/lib/offer-letter/dates";
import { cleanText, parseSalary, toLetterData, validateForm, type OfferLetterFormState } from "@/lib/offer-letter/form";

const inputSchema = z.object({
  letterDate: z.string().max(10),
  fullName: z.string().max(500),
  positionType: z.enum(["CHEF", "OTHER"]),
  positionName: z.string().max(500),
  city: z.string().max(500),
  reportingDate: z.string().max(10),
  acceptBy: z.string().max(10),
  acceptByEdited: z.boolean(),
  salary: z.string().max(30),
  company: z.string().max(500),
  footerAddress: z.string().max(1000),
});

export type SaveResult = { ok: true; id: string } | { ok: false; message: string };

/**
 * Creates the letter (no id) or updates it (id). Same rules as the form, checked again on the server.
 * Called when HR clicks Download, so a downloaded letter always exists in the list.
 */
export async function saveOfferLetter(id: string | null, input: OfferLetterFormState): Promise<SaveResult> {
  const user = await requireOfferLetterActor();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Some details are missing or wrong. Please check the form." };
  const form = parsed.data;
  if (Object.keys(validateForm(form)).length > 0) {
    return { ok: false, message: "Some details are missing or wrong. Please check the form." };
  }

  const letter = toLetterData(form);
  const data = {
    letterDate: isoToDate(letter.letterDate),
    fullName: letter.fullName,
    positionType: letter.positionType,
    positionName: letter.positionName,
    city: letter.city,
    reportingDate: isoToDate(letter.reportingDate),
    acceptBy: isoToDate(letter.acceptBy),
    salary: parseSalary(form.salary),
    company: cleanText(form.company).toUpperCase(),
    footerAddress: letter.footerAddress,
  };

  try {
    if (id) {
      const existing = await db.offerLetter.findUnique({ where: { id }, select: { id: true } });
      if (!existing) return { ok: false, message: "This letter no longer exists. Please start a new one." };
      await db.offerLetter.update({ where: { id }, data });
      revalidatePath("/offer-letter");
      return { ok: true, id };
    }
    const created = await db.offerLetter.create({
      data: { ...data, createdByUserId: user.id, createdByName: user.name },
      select: { id: true },
    });
    revalidatePath("/offer-letter");
    return { ok: true, id: created.id };
  } catch {
    return { ok: false, message: "The letter could not be saved. Please try again." };
  }
}
