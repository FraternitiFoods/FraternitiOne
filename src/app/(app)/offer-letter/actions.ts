"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { MAX_PDF_BYTES, buildOfferEmail, pickFrom, resolveRecipients } from "@/lib/offer-letter/email";
import { rowToLetterData } from "@/lib/offer-letter/data";
import { offerSheetConfigured, offerSheetRow, pushOfferLettersToSheet } from "@/lib/offer-letter/sheet-sync";
import { requireOfferLetterActor } from "@/lib/offer-letter/access";
import { REPORTING_OPTIONS } from "@/lib/offer-letter/format";
import { isoToDate } from "@/lib/offer-letter/dates";
import { cleanText, parseSalary, pdfFileName, toLetterData, validateForm, type OfferLetterFormState } from "@/lib/offer-letter/form";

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
  reportingTo: z.array(z.enum(REPORTING_OPTIONS)).max(REPORTING_OPTIONS.length),
});

/** Copies the saved letter to the Google Sheet after the response. Never blocks or fails the save/send. */
function syncToSheet(id: string) {
  if (!offerSheetConfigured()) return;
  after(async () => {
    try {
      const row = await db.offerLetter.findUnique({ where: { id } });
      if (row) await pushOfferLettersToSheet([offerSheetRow({ ...row, data: rowToLetterData(row) })]);
    } catch (e) {
      console.error("[offer-letter] sheet sync failed", id, e instanceof Error ? e.message : e);
    }
  });
}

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
    reportingTo: letter.reportingTo,
  };

  try {
    if (id) {
      const existing = await db.offerLetter.findUnique({ where: { id }, select: { id: true } });
      if (!existing) return { ok: false, message: "This letter no longer exists. Please start a new one." };
      await db.offerLetter.update({ where: { id }, data });
      revalidatePath("/offer-letter");
      syncToSheet(id);
      return { ok: true, id };
    }
    const created = await db.offerLetter.create({
      data: { ...data, createdByUserId: user.id, createdByName: user.name },
      select: { id: true },
    });
    revalidatePath("/offer-letter");
    syncToSheet(created.id);
    return { ok: true, id: created.id };
  } catch {
    return { ok: false, message: "The letter could not be saved. Please try again." };
  }
}

export type SendResult = { ok: true; sentTo: string } | { ok: false; message: string };

/**
 * Emails a SAVED letter (id) with its PDF attached. The wording comes from the saved row, never from the browser;
 * the browser only supplies the PDF it already rendered for the preview. Always a real send (not gated by emailMode).
 */
export async function sendOfferLetterEmail(input: { id: string; to: string; extraCc: string; pdfBase64: string }): Promise<SendResult> {
  const user = await requireOfferLetterActor();
  const recipients = resolveRecipients(String(input.to ?? "").slice(0, 300), String(input.extraCc ?? "").slice(0, 1000));
  if (!recipients.ok) return { ok: false, message: recipients.message };

  const pdf = Buffer.from(String(input.pdfBase64 ?? ""), "base64");
  if (pdf.length === 0 || pdf.length > MAX_PDF_BYTES || pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return { ok: false, message: "The PDF could not be attached. Please try again." };
  }

  const row = await db.offerLetter.findUnique({ where: { id: input.id } });
  if (!row) return { ok: false, message: "This letter no longer exists. Please start a new one." };
  const letter = rowToLetterData(row);
  const mail = buildOfferEmail(letter);
  const { from, replyTo } = pickFrom(user, process.env.EMAIL_FROM ?? "", process.env.NODE_ENV === "production");
  if (!from) return { ok: false, message: "Email is not set up on this server (EMAIL_FROM is missing)." };

  try {
    await sendEmail({
      from,
      replyTo,
      to: recipients.to,
      cc: recipients.cc,
      // A copy for the sender's own inbox (Resend mails never appear in their Sent folder).
      bcc: [replyTo].filter((e) => !recipients.to.includes(e) && !recipients.cc.includes(e)),
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: [{ filename: pdfFileName(letter.fullName), content: pdf }],
    });
  } catch {
    return { ok: false, message: "The email could not be sent. Nothing was marked as sent. Please try again." };
  }

  const sentTo = recipients.to[0];
  try {
    await db.offerLetter.update({ where: { id: row.id }, data: { sentAt: new Date(), sentTo, sentByName: user.name } });
    revalidatePath("/offer-letter");
  } catch {
    // The mail is already out; only the "Sent" note failed to save.
  }
  syncToSheet(row.id);
  return { ok: true, sentTo };
}
