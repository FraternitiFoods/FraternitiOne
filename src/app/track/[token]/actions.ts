"use server";

import { db } from "@/lib/db";
import { loadUsableTrackToken, recentTokenSubmissions, TRACK_SUBMISSIONS_PER_HOUR } from "@/lib/track-token";
import { DispatchInputSchema, ReceivingInputSchema } from "@/lib/po-track-input";

export type PublicFormState = { error?: string; success?: boolean } | undefined;

const GENERIC_EXPIRED = "This link is invalid or has expired. Please ask for a new one.";

/**
 * The no-login dispatch / receiving form (replaces the sheet's Google Forms).
 * The token in the URL is the only credential: it is re-checked on every
 * submit (hash lookup, expiry, revocation), it picks the PO and the form kind
 * itself (nothing about which PO is taken from the form fields), input is
 * validated with the same rules as the logged-in forms, and submissions are
 * rate-limited per PO. It never reads or returns anything beyond success/error.
 */
export async function submitTrackForm(token: string, _prev: PublicFormState, formData: FormData): Promise<PublicFormState> {
  const row = await loadUsableTrackToken(token);
  if (!row) return { error: GENERIC_EXPIRED };

  if ((await recentTokenSubmissions(row.poId, row.kind)) >= TRACK_SUBMISSIONS_PER_HOUR) {
    return { error: "Too many submissions for this order in the last hour. Please try again later." };
  }

  const input = Object.fromEntries(formData.entries());
  if (row.kind === "DISPATCH") {
    const parsed = DispatchInputSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
    const d = parsed.data;
    await db.poDispatch.create({
      data: {
        poId: row.poId,
        dispatchDate: new Date(`${d.dispatchDate}T00:00:00.000Z`),
        type: d.type,
        truckNumber: d.truckNumber,
        truckCapacity: d.truckCapacity,
        transportCharges: d.transportCharges,
        remarks: d.remarks,
        submittedBy: "token",
      },
    });
  } else {
    const parsed = ReceivingInputSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
    const d = parsed.data;
    await db.poReceiving.create({
      data: {
        poId: row.poId,
        receivingDate: new Date(`${d.receivingDate}T00:00:00.000Z`),
        type: d.type,
        supervisorName: d.supervisorName,
        damageDetails: d.damageDetails,
        remarks: d.remarks,
        submittedBy: "token",
      },
    });
  }
  return { success: true };
}
