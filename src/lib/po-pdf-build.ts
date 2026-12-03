import "server-only";

import { db } from "@/lib/db";
import { getPurchaseOrderById } from "@/lib/boq-data";
import { decToNumber } from "@/lib/boq-calc";
import { buildUniqueId } from "@/lib/site-ids";
import {
  generatePurchaseOrderPdf,
  type PoPdfCompany,
  type PoPdfIds,
  type PoPdfSite,
  type PoPdfVendor,
} from "@/lib/po-pdf";

/**
 * Builds a PO's PDF from the PO's own stored snapshots (never from live
 * Vendor/Site/Settings rows). Shared by the PDF download route and the
 * vendor email, so both always send exactly the same document.
 *
 * Only the Outlet ID is snapshotted on the PO; the category/vendor codes are
 * read live because they never change after creation.
 */
export async function buildPurchaseOrderPdf(poId: string) {
  const po = await getPurchaseOrderById(poId);
  if (!po) return null;

  const company = po.companySnapshot as unknown as PoPdfCompany;
  const vendor = po.vendorSnapshot as unknown as PoPdfVendor;
  const site = po.siteSnapshot as unknown as PoPdfSite;
  const terms = (po.termsSnapshot as unknown as { poTerms?: string[] }).poTerms ?? [];

  const [category, categoryVendor] = await Promise.all([
    db.category.findUnique({ where: { id: po.categoryId }, select: { code: true } }),
    db.categoryVendor.findUnique({
      where: { categoryId_vendorId: { categoryId: po.categoryId, vendorId: po.vendorId } },
      select: { code: true },
    }),
  ]);
  const outletId = site.outletId ?? null;
  const ids: PoPdfIds = {
    outletId,
    categoryCode: category?.code ?? null,
    vendorCode: categoryVendor?.code ?? null,
    uniqueId: outletId && categoryVendor?.code ? buildUniqueId(outletId, categoryVendor.code) : null,
  };

  const bytes = await generatePurchaseOrderPdf({
    poNumber: po.poNumber,
    poDate: po.poDate,
    deliveryBy: po.deliveryBy,
    deliveryDays: po.deliveryDays,
    paymentTerms: po.paymentTerms,
    gstPercent: decToNumber(po.gstPercent) ?? 0,
    discountPercent: decToNumber(po.discountPercent) ?? 0,
    discountAmount: decToNumber(po.discountAmount) ?? 0,
    subtotal: decToNumber(po.subtotal) ?? 0,
    gstAmount: decToNumber(po.gstAmount) ?? 0,
    total: decToNumber(po.total) ?? 0,
    ids,
    company,
    vendor,
    site,
    categoryName: po.category.displayName,
    terms,
    lines: po.lines.map((line) => ({
      nameSnapshot: line.nameSnapshot,
      remarkSize: line.remarkSize,
      qty: decToNumber(line.qty) ?? 0,
      rate: decToNumber(line.rate) ?? 0,
      amount: decToNumber(line.amount) ?? 0,
      photoStorageKey: line.photoStorageKey,
    })),
  });

  return { po, bytes, ids };
}
