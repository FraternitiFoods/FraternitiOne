"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canCreatePo } from "@/lib/permissions";
import { checkModeAllowsWrite } from "@/lib/site-boq-write-guard";
import { emailVendorPo, issueTrackLink } from "@/lib/po-mail";
import { DispatchInputSchema, ReceivingInputSchema } from "@/lib/po-track-input";

export type ActionState = { error?: string; success?: boolean; message?: string; link?: string } | undefined;

/** PO tracking is PO data (website-native), so like PO creation it is allowed in either mode; the role is the PO roles. */
async function guard(): Promise<{ ok: true; user: Awaited<ReturnType<typeof requireUser>> } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!canCreatePo(user)) return { ok: false, error: "You don't have permission to do this." };
  const mode = await checkModeAllowsWrite("purchaseOrder");
  if (!mode.ok) return { ok: false, error: mode.error };
  return { ok: true, user };
}

const dateOrNull = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || !Number.isNaN(new Date(`${v}T00:00:00.000Z`).getTime()), "Enter a valid date.");

function revalidateTracking(poId: string) {
  revalidatePath("/site-boq/tracking");
  revalidatePath(`/site-boq/tracking/${poId}`);
}

/** The expected dispatch / delivery dates are typed in by a person (sheet PO Tracker columns G/H); reminders and "Delayed" key off them. */
export async function updateExpectedDates(poId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const g = await guard();
  if (!g.ok) return { error: g.error };

  const parsed = z
    .object({ expectedDispatchOn: dateOrNull, expectedDeliveryOn: dateOrNull })
    .safeParse({ expectedDispatchOn: formData.get("expectedDispatchOn"), expectedDeliveryOn: formData.get("expectedDeliveryOn") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { expectedDispatchOn, expectedDeliveryOn } = parsed.data;

  const po = await db.purchaseOrder.findUnique({ where: { id: poId } });
  if (!po) return { error: "Purchase order not found." };

  const toDate = (v: string | null) => (v ? new Date(`${v}T00:00:00.000Z`) : null);
  const next = { expectedDispatchOn: toDate(expectedDispatchOn), expectedDeliveryOn: toDate(expectedDeliveryOn) };
  await db.$transaction(async (tx) => {
    // A changed date re-arms its reminder.
    await tx.purchaseOrder.update({
      where: { id: poId },
      data: {
        ...next,
        ...(next.expectedDispatchOn?.getTime() !== po.expectedDispatchOn?.getTime() ? { dispatchMailSentAt: null } : {}),
        ...(next.expectedDeliveryOn?.getTime() !== po.expectedDeliveryOn?.getTime() ? { deliveryMailSentAt: null } : {}),
      },
    });
    await writeAuditEvent(tx, {
      actor: g.user,
      entityType: "PurchaseOrder",
      entityId: poId,
      action: "UPDATE",
      oldValue: { expectedDispatchOn: po.expectedDispatchOn, expectedDeliveryOn: po.expectedDeliveryOn },
      newValue: next,
      reference: `Expected dates set on ${po.poNumber}`,
    });
  });
  revalidateTracking(poId);
  return { success: true, message: "Dates saved." };
}

/** Internal (logged-in) dispatch entry — the same record the no-login link creates. */
export async function addDispatch(poId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const g = await guard();
  if (!g.ok) return { error: g.error };
  const parsed = DispatchInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const d = parsed.data;
  if (!(await db.purchaseOrder.findUnique({ where: { id: poId }, select: { id: true } }))) return { error: "Purchase order not found." };

  await db.$transaction(async (tx) => {
    const row = await tx.poDispatch.create({
      data: { poId, dispatchDate: new Date(`${d.dispatchDate}T00:00:00.000Z`), type: d.type, truckNumber: d.truckNumber, truckCapacity: d.truckCapacity, transportCharges: d.transportCharges, remarks: d.remarks, submittedBy: g.user.id },
    });
    await writeAuditEvent(tx, { actor: g.user, entityType: "PurchaseOrder", entityId: poId, action: "CREATE", newValue: { dispatchId: row.id, type: d.type, dispatchDate: d.dispatchDate }, reference: "Dispatch recorded" });
  });
  revalidateTracking(poId);
  return { success: true, message: "Dispatch recorded." };
}

/** Internal (logged-in) receiving entry. */
export async function addReceiving(poId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const g = await guard();
  if (!g.ok) return { error: g.error };
  const parsed = ReceivingInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const d = parsed.data;
  if (!(await db.purchaseOrder.findUnique({ where: { id: poId }, select: { id: true } }))) return { error: "Purchase order not found." };

  await db.$transaction(async (tx) => {
    const row = await tx.poReceiving.create({
      data: { poId, receivingDate: new Date(`${d.receivingDate}T00:00:00.000Z`), type: d.type, supervisorName: d.supervisorName, damageDetails: d.damageDetails, remarks: d.remarks, submittedBy: g.user.id },
    });
    await writeAuditEvent(tx, { actor: g.user, entityType: "PurchaseOrder", entityId: poId, action: "CREATE", newValue: { receivingId: row.id, type: d.type, receivingDate: d.receivingDate }, reference: "Receiving recorded" });
  });
  revalidateTracking(poId);
  return { success: true, message: "Receiving recorded." };
}

/** Admin/PO user copies a fresh no-login form link (the same one the reminder email carries). The raw token is shown once and never stored. */
export async function generateFormLink(poId: string, kind: "DISPATCH" | "RECEIVING"): Promise<ActionState> {
  const g = await guard();
  if (!g.ok) return { error: g.error };
  if (!(await db.purchaseOrder.findUnique({ where: { id: poId }, select: { id: true } }))) return { error: "Purchase order not found." };
  const link = await issueTrackLink(poId, kind);
  return { success: true, link };
}

/** The sheet's "Vendor ko Email" button. In LOG_ONLY email mode this only records what would be sent. */
export async function emailPoToVendor(poId: string): Promise<ActionState> {
  const g = await guard();
  if (!g.ok) return { error: g.error };
  const r = await emailVendorPo(poId);
  revalidateTracking(poId);
  if (r.status === "FAILED") return { error: r.error ?? "Could not send." };
  return { success: true, message: r.status === "SENT" ? "Email sent to the vendor." : "Email mode is LOG_ONLY: logged, nothing was sent." };
}
