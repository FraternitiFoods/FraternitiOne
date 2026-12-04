"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { writeAuditEvent } from "@/lib/audit";
import { canEditSiteItemTracking, canEditItems, canEditRateOverride } from "@/lib/permissions";
import { checkModeAllowsWrite, isSiteItemEditableForLock } from "@/lib/site-boq-write-guard";
import { decToNumber } from "@/lib/boq-calc";
import { applyExtraQty, sizeToQty, usesSizeQty } from "@/lib/qty-rules";
import { allocateCategoryCode } from "@/lib/rm-ids";
import { cloudinaryConfig, uploadItemPhoto } from "@/lib/cloudinary";
import { isJpeg, MAX_UPLOAD_BYTES, newItemPhotoPublicId } from "@/lib/item-photo";

export type ActionState = { error?: string; success?: boolean } | undefined;

const nullableTextSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

const nullableNumberSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.coerce.number().nullable()
);

function revalidateBoqPages() {
  revalidatePath("/site-boq");
  revalidatePath("/site-boq/site-view");
  revalidatePath("/site-boq/items");
}

/**
 * Shared by every SiteItem field-edit action below: a caller-supplied
 * permission check (role varies — qty/remark/tracking allow every internal
 * role, rate_override is Admin only), mode (section 1) and the Site lock gate
 * (sections 3/5 — nobody, not even Admin, edits a locked site's qty/remark/
 * rateOverride/tracking fields). Returns the Site row too since callers need
 * its name for the audit reference.
 */
async function guardSiteWrite(
  siteId: string,
  hasPermission: boolean
): Promise<{ ok: true; site: { id: string; name: string } } | { ok: false; error: string }> {
  if (!hasPermission) {
    return { ok: false, error: "You don't have permission to edit this." };
  }

  const modeCheck = await checkModeAllowsWrite("siteItem");
  if (!modeCheck.ok) return modeCheck;

  const site = await db.site.findUnique({ where: { id: siteId } });
  if (!site) return { ok: false, error: "Site not found." };

  const lockCheck = isSiteItemEditableForLock(site);
  if (!lockCheck.ok) return lockCheck;

  return { ok: true, site };
}

/**
 * plan.md section 4.3 "inline qty edit" + section 5 row 2. Qty and remark/
 * size are separate actions (not one combined form) so each table cell can
 * be its own independent inline-edit `<form>` — HTML doesn't let one `<form>`
 * span two `<td>`s. Upserts the SiteItem row since plan.md section 3 only
 * creates one "when something is non-empty" — editing qty up from nothing
 * must be able to create it.
 */
export async function updateSiteItemQty(
  siteId: string,
  itemId: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const guard = await guardSiteWrite(siteId, canEditSiteItemTracking(user));
  if (!guard.ok) return { error: guard.error };

  const parsed = z.object({ qty: z.coerce.number().min(0, "Qty can't be negative.") }).safeParse({
    qty: formData.get("qty"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const typedQty = parsed.data.qty;

  const [existing, item] = await Promise.all([
    db.siteItem.findUnique({ where: { siteId_itemId: { siteId, itemId } } }),
    db.item.findUnique({ where: { id: itemId }, select: { finalVendorId: true, category: { select: { name: true } } } }),
  ]);
  if (!item) return { error: "Item not found." };

  // Sheet rule (Tiles): the typed qty gets +10% and the remark records the base.
  const extra = applyExtraQty(item.category.name, typedQty, existing?.remarkSize ?? null);
  const qty = extra.qty;
  const remarkChanged = extra.remarkSize !== (existing?.remarkSize ?? null);
  // Sheet rule (per-site Final Vendor): entering a qty where the site has no vendor yet copies the item's default vendor.
  const fillVendor = qty > 0 && !existing?.vendorId && item.finalVendorId ? item.finalVendorId : null;

  const data = {
    qty,
    ...(remarkChanged ? { remarkSize: extra.remarkSize } : {}),
    ...(fillVendor ? { vendorId: fillVendor } : {}),
  };

  await db.$transaction(async (tx) => {
    const updated = await tx.siteItem.upsert({
      where: { siteId_itemId: { siteId, itemId } },
      update: data,
      create: { siteId, itemId, ...data },
    });

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteItem",
      entityId: updated.id,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: existing ? { qty: decToNumber(existing.qty) } : null,
      newValue: data,
      reference: `Qty edited on "${guard.site.name}"`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}

/** plan.md section 4.3 "inline remark/size edit" + section 5 row 2. See updateSiteItemQty for why this is a separate action. */
export async function updateSiteItemRemark(
  siteId: string,
  itemId: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const guard = await guardSiteWrite(siteId, canEditSiteItemTracking(user));
  if (!guard.ok) return { error: guard.error };

  const parsed = z.object({ remarkSize: nullableTextSchema }).safeParse({
    remarkSize: formData.get("remarkSize"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { remarkSize } = parsed.data;

  const [existing, item] = await Promise.all([
    db.siteItem.findUnique({ where: { siteId_itemId: { siteId, itemId } } }),
    db.item.findUnique({ where: { id: itemId }, select: { finalVendorId: true, category: { select: { name: true } } } }),
  ]);
  if (!item) return { error: "Item not found." };

  // Sheet rule (Wallpaper & Decor, Photo Frames): a size like "58*141" in Remark/Size sets the qty (sq ft).
  const sizeQty = usesSizeQty(item.category.name) ? sizeToQty(remarkSize) : null;
  const fillVendor = sizeQty !== null && sizeQty > 0 && !existing?.vendorId && item.finalVendorId ? item.finalVendorId : null;
  const data = {
    remarkSize,
    ...(sizeQty !== null ? { qty: sizeQty } : {}),
    ...(fillVendor ? { vendorId: fillVendor } : {}),
  };

  await db.$transaction(async (tx) => {
    const updated = await tx.siteItem.upsert({
      where: { siteId_itemId: { siteId, itemId } },
      update: data,
      create: { siteId, itemId, ...data },
    });

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteItem",
      entityId: updated.id,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: existing ? { remarkSize: existing.remarkSize } : null,
      newValue: data,
      reference: `Remark/size edited on "${guard.site.name}"`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}

const TrackingSchema = z.object({
  poAmount: nullableNumberSchema,
  boqLink: nullableTextSchema,
  poLink: nullableTextSchema,
  approvedVia: nullableTextSchema,
  link: nullableTextSchema,
  advanceGiven: nullableNumberSchema,
  stage: nullableTextSchema,
  followUp: nullableTextSchema,
  remarks: nullableTextSchema,
});

/** plan.md section 4.3 "tracking-fields drawer" + section 5 row 2 (order-tracking fields). */
export async function updateSiteItemTracking(
  siteId: string,
  itemId: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const guard = await guardSiteWrite(siteId, canEditSiteItemTracking(user));
  if (!guard.ok) return { error: guard.error };

  const parsed = TrackingSchema.safeParse({
    poAmount: formData.get("poAmount"),
    boqLink: formData.get("boqLink"),
    poLink: formData.get("poLink"),
    approvedVia: formData.get("approvedVia"),
    link: formData.get("link"),
    advanceGiven: formData.get("advanceGiven"),
    stage: formData.get("stage"),
    followUp: formData.get("followUp"),
    remarks: formData.get("remarks"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  const existing = await db.siteItem.findUnique({ where: { siteId_itemId: { siteId, itemId } } });

  await db.$transaction(async (tx) => {
    const updated = await tx.siteItem.upsert({
      where: { siteId_itemId: { siteId, itemId } },
      update: data,
      create: { siteId, itemId, ...data },
    });

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteItem",
      entityId: updated.id,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: existing
        ? {
            poAmount: decToNumber(existing.poAmount),
            boqLink: existing.boqLink,
            poLink: existing.poLink,
            approvedVia: existing.approvedVia,
            link: existing.link,
            advanceGiven: decToNumber(existing.advanceGiven),
            stage: existing.stage,
            followUp: existing.followUp,
            remarks: existing.remarks,
          }
        : null,
      newValue: data,
      reference: `Tracking fields edited on "${guard.site.name}"`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}

/**
 * Per-site Final Vendor (the sheet's PerSiteVendor): Admin picks which vendor's
 * rate applies to THIS site's line. Empty = follow the item's default vendor.
 * Same mode + site-lock gate as every SiteItem edit, so a locked (delivered)
 * site's vendor can't change. The vendor must serve the item's category.
 */
export async function updateSiteItemVendor(
  siteId: string,
  itemId: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const guard = await guardSiteWrite(siteId, canEditItems(user));
  if (!guard.ok) return { error: guard.error };

  const raw = formData.get("vendorId");
  const vendorId = typeof raw === "string" && raw.trim() ? raw.trim() : null;

  const item = await db.item.findUnique({ where: { id: itemId }, select: { categoryId: true } });
  if (!item) return { error: "Item not found." };
  if (vendorId) {
    const link = await db.categoryVendor.findUnique({ where: { categoryId_vendorId: { categoryId: item.categoryId, vendorId } } });
    if (!link) return { error: "That vendor doesn't serve this item's category." };
  }

  const existing = await db.siteItem.findUnique({ where: { siteId_itemId: { siteId, itemId } } });

  await db.$transaction(async (tx) => {
    const updated = await tx.siteItem.upsert({
      where: { siteId_itemId: { siteId, itemId } },
      update: { vendorId },
      create: { siteId, itemId, vendorId },
    });

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteItem",
      entityId: updated.id,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: existing ? { vendorId: existing.vendorId } : null,
      newValue: { vendorId },
      reference: `Final vendor edited on "${guard.site.name}"`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}

/** "" / 0 / negative / unparseable -> null, matching plan.md's "0 or empty both mean missing" rate rule. */
function parseRateField(value: FormDataEntryValue | null): number | null {
  if (value === null) return null;
  const str = String(value).trim();
  if (!str) return null;
  const n = Number(str);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * plan.md section 3's deferred "support a site-specific override later",
 * built now per this session's instruction: Admin only (unlike qty/remark/
 * tracking, which every internal role can edit), still gated by mode and the
 * Site lock — same guardSiteWrite every other SiteItem field goes through.
 */
export async function updateSiteItemRateOverride(
  siteId: string,
  itemId: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const guard = await guardSiteWrite(siteId, canEditRateOverride(user));
  if (!guard.ok) return { error: guard.error };

  const rateOverride = parseRateField(formData.get("rateOverride"));

  const existing = await db.siteItem.findUnique({ where: { siteId_itemId: { siteId, itemId } } });

  await db.$transaction(async (tx) => {
    const updated = await tx.siteItem.upsert({
      where: { siteId_itemId: { siteId, itemId } },
      update: { rateOverride },
      create: { siteId, itemId, rateOverride },
    });

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "SiteItem",
      entityId: updated.id,
      action: existing ? "UPDATE" : "CREATE",
      oldValue: existing ? { rateOverride: decToNumber(existing.rateOverride) } : null,
      newValue: { rateOverride },
      reference: `Rate override edited on "${guard.site.name}"`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}

const ItemCoreSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  sizeNote: nullableTextSchema,
  note: nullableTextSchema,
  finalVendorId: nullableTextSchema,
});

async function resolveRates(categoryId: string, formData: FormData) {
  const categoryVendors = await db.categoryVendor.findMany({
    where: { categoryId },
    include: { vendor: { select: { id: true, name: true } } },
  });
  const rates = new Map<string, number | null>();
  for (const cv of categoryVendors) {
    rates.set(cv.vendorId, parseRateField(formData.get(`rate_${cv.vendorId}`)));
  }
  return { categoryVendors, rates };
}

function validateFinalVendor(
  finalVendorId: string | null,
  categoryVendors: { vendorId: string }[],
  rates: Map<string, number | null>
): string | null {
  if (!finalVendorId) return null;
  if (!categoryVendors.some((cv) => cv.vendorId === finalVendorId)) {
    return "Final vendor must be one of this category's vendors.";
  }
  if (!rates.get(finalVendorId)) {
    return "Set a rate for the final vendor before choosing it as final.";
  }
  return null;
}

/** plan.md section 4.3 "Admin can add an item (name, vendor rates, final vendor)" — photo upload is milestone M4. */
export async function createItem(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canEditItems(user)) return { error: "You don't have permission to do this." };

  const modeCheck = await checkModeAllowsWrite("item");
  if (!modeCheck.ok) return { error: modeCheck.error };

  const categoryId = String(formData.get("categoryId") ?? "");
  const category = await db.category.findUnique({ where: { id: categoryId } });
  if (!category) return { error: "Category not found." };

  const parsed = ItemCoreSchema.safeParse({
    name: formData.get("name"),
    sizeNote: formData.get("sizeNote"),
    note: formData.get("note"),
    finalVendorId: formData.get("finalVendorId"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  const { categoryVendors, rates } = await resolveRates(categoryId, formData);
  const finalVendorError = validateFinalVendor(data.finalVendorId, categoryVendors, rates);
  if (finalVendorError) return { error: finalVendorError };

  const sourceKey = `WEB-${randomUUID()}`;

  await db.$transaction(async (tx) => {
    const created = await tx.item.create({
      data: {
        sourceKey,
        categoryId,
        name: data.name,
        sizeNote: data.sizeNote,
        note: data.note,
        finalVendorId: data.finalVendorId,
      },
    });

    for (const [vendorId, rate] of rates) {
      await tx.vendorRate.create({ data: { itemId: created.id, vendorId, rate } });
    }

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Item",
      entityId: created.id,
      action: "CREATE",
      newValue: { ...data, categoryId, rates: Object.fromEntries(rates) },
      reference: "Created via Site BOQ item management",
    });
  });

  revalidateBoqPages();
  return { success: true };
}

export async function updateItem(itemId: string, _prevState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canEditItems(user)) return { error: "You don't have permission to do this." };

  const modeCheck = await checkModeAllowsWrite("item");
  if (!modeCheck.ok) return { error: modeCheck.error };

  const existing = await db.item.findUnique({ where: { id: itemId }, include: { vendorRates: true } });
  if (!existing) return { error: "Item not found." };

  const parsed = ItemCoreSchema.safeParse({
    name: formData.get("name"),
    sizeNote: formData.get("sizeNote"),
    note: formData.get("note"),
    finalVendorId: formData.get("finalVendorId"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const data = parsed.data;

  const { categoryVendors, rates } = await resolveRates(existing.categoryId, formData);
  const finalVendorError = validateFinalVendor(data.finalVendorId, categoryVendors, rates);
  if (finalVendorError) return { error: finalVendorError };

  const oldRates = Object.fromEntries(existing.vendorRates.map((vr) => [vr.vendorId, decToNumber(vr.rate)]));

  await db.$transaction(async (tx) => {
    const updated = await tx.item.update({
      where: { id: itemId },
      data: { name: data.name, sizeNote: data.sizeNote, note: data.note, finalVendorId: data.finalVendorId },
    });

    for (const [vendorId, rate] of rates) {
      await tx.vendorRate.upsert({
        where: { itemId_vendorId: { itemId, vendorId } },
        update: { rate },
        create: { itemId, vendorId, rate },
      });
    }

    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Item",
      entityId: updated.id,
      action: "UPDATE",
      oldValue: {
        name: existing.name,
        sizeNote: existing.sizeNote,
        note: existing.note,
        finalVendorId: existing.finalVendorId,
        rates: oldRates,
      },
      newValue: { ...data, rates: Object.fromEntries(rates) },
      reference: "Updated via Site BOQ item management",
    });
  });

  revalidateBoqPages();
  return { success: true };
}

const CategorySchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(60, "Name is too long."),
  group: z.enum(["OPERATING", "INTERIOR"]),
});

/**
 * Add a category (Admin; a BOQ data write, so WEBSITE_LIVE only). Gets its
 * 3-letter code (sheet IDs.js: the fixed code for an original category name,
 * otherwise generated) which never changes. Items are then added to it from
 * Items & Qty and are shared by every site.
 */
export async function createCategory(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canEditItems(user)) return { error: "You don't have permission to do this." };

  const modeCheck = await checkModeAllowsWrite("item");
  if (!modeCheck.ok) return { error: modeCheck.error };

  const parsed = CategorySchema.safeParse({ name: formData.get("name"), group: formData.get("group") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { name, group } = parsed.data;

  const taken = await db.category.findFirst({
    where: { OR: [{ name: { equals: name, mode: "insensitive" } }, { displayName: { equals: name, mode: "insensitive" } }] },
  });
  if (taken) return { error: "A category with this name already exists." };

  await db.$transaction(async (tx) => {
    const code = await allocateCategoryCode(tx, name);
    const last = await tx.category.aggregate({ _max: { sortOrder: true } });
    const created = await tx.category.create({
      data: { name, displayName: name, group, code, sortOrder: (last._max.sortOrder ?? 0) + 1 },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Item",
      entityId: created.id,
      action: "CREATE",
      newValue: { category: name, group, code },
      reference: "Category created via Site BOQ",
    });
  });

  updateTag("boq-categories");
  revalidateBoqPages();
  return { success: true };
}

/**
 * Sets (adds or replaces) the one photo of an item, shown in the Items table
 * and snapshotted onto new Purchase Orders. Admin only, WEBSITE_LIVE mode only
 * (same gate as every other item edit). Called from the client with the picture
 * the browser already shrank to a JPEG (image-resize.ts); everything is
 * re-checked here, so a forged call can't store a non-JPEG or a huge file.
 * The Cloudinary id is unique per upload and old assets are never deleted: a PO
 * that snapshotted the previous URL keeps its picture.
 */
export async function setItemPhoto(itemId: string, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!canEditItems(user)) return { error: "You don't have permission to do this." };

  const modeCheck = await checkModeAllowsWrite("item");
  if (!modeCheck.ok) return { error: modeCheck.error };

  if (typeof itemId !== "string" || !itemId) return { error: "Invalid request." };
  const item = await db.item.findUnique({ where: { id: itemId }, select: { id: true, name: true } });
  if (!item) return { error: "Item not found." };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Please choose a picture." };
  if (file.size > MAX_UPLOAD_BYTES) return { error: "That picture is too large. Please try a smaller one." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isJpeg(bytes)) return { error: "Unsupported picture. Please try again with a JPG, PNG or WebP image." };

  if (!cloudinaryConfig()) return { error: "Photo storage isn't configured on the server." };

  let uploaded: Awaited<ReturnType<typeof uploadItemPhoto>>;
  try {
    uploaded = await uploadItemPhoto({ bytes, contentType: "image/jpeg", publicId: newItemPhotoPublicId(item.id) });
  } catch (e) {
    console.error("Item photo upload failed:", e instanceof Error ? e.message : e);
    return { error: "Couldn't upload the photo. Please try again." };
  }

  await db.$transaction(async (tx) => {
    const previous = await tx.itemPhoto.findUnique({
      where: { itemId_sortOrder: { itemId: item.id, sortOrder: 0 } },
      select: { url: true },
    });
    await tx.itemPhoto.upsert({
      where: { itemId_sortOrder: { itemId: item.id, sortOrder: 0 } },
      update: { storageKey: `cloudinary:${uploaded.publicId}`, url: uploaded.url, contentHash: null },
      create: { itemId: item.id, sortOrder: 0, storageKey: `cloudinary:${uploaded.publicId}`, url: uploaded.url },
    });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Item",
      entityId: item.id,
      action: "UPDATE",
      oldValue: { photoUrl: previous?.url ?? null },
      newValue: { photoUrl: uploaded.url },
      reference: `${previous ? "Replaced" : "Added"} item photo: ${item.name}`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}

/** Removes the item's photo (slot 0). Same guards as setItemPhoto. The Cloudinary asset is kept on purpose (existing POs may reference it). Already gone = success. */
export async function removeItemPhoto(itemId: string): Promise<ActionState> {
  const user = await requireUser();
  if (!canEditItems(user)) return { error: "You don't have permission to do this." };

  const modeCheck = await checkModeAllowsWrite("item");
  if (!modeCheck.ok) return { error: modeCheck.error };

  if (typeof itemId !== "string" || !itemId) return { error: "Invalid request." };
  const item = await db.item.findUnique({ where: { id: itemId }, select: { id: true, name: true } });
  if (!item) return { error: "Item not found." };

  await db.$transaction(async (tx) => {
    const previous = await tx.itemPhoto.findUnique({
      where: { itemId_sortOrder: { itemId: item.id, sortOrder: 0 } },
      select: { url: true },
    });
    if (!previous) return;
    await tx.itemPhoto.deleteMany({ where: { itemId: item.id, sortOrder: 0 } });
    await writeAuditEvent(tx, {
      actor: user,
      entityType: "Item",
      entityId: item.id,
      action: "UPDATE",
      oldValue: { photoUrl: previous.url },
      newValue: { photoUrl: null },
      reference: `Removed item photo: ${item.name}`,
    });
  });

  revalidateBoqPages();
  return { success: true };
}
