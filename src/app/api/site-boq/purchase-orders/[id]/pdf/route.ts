import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { canCreatePo } from "@/lib/permissions";
import { buildPurchaseOrderPdf } from "@/lib/po-pdf-build";

/**
 * plan.md section 4.5 "Download PDF" — regenerates the PDF on every request
 * from the PurchaseOrder's own stored snapshots (never from live
 * Vendor/Site/Settings rows), so a re-download always matches what was true
 * when the PO was created even if those rows have since changed.
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/site-boq/purchase-orders/[id]/pdf">) {
  const user = await requireUser();
  if (!canCreatePo(user)) {
    return NextResponse.json({ error: "You don't have permission to do this." }, { status: 403 });
  }

  const { id } = await params;
  const built = await buildPurchaseOrderPdf(id);
  if (!built) {
    return NextResponse.json({ error: "Purchase order not found." }, { status: 404 });
  }

  return new NextResponse(Buffer.from(built.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${built.po.poNumber.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf"`,
    },
  });
}
