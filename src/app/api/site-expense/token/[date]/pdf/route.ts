import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { canViewSiteExpenseToken } from "@/lib/permissions";
import { isValidIsoDate, todayInIst, validateTokenDate } from "@/lib/site-expense-calc";
import { getToken } from "@/lib/site-expense-token-data";
import { tokenFileName } from "@/lib/site-expense-token-calc";
import { generateTokenPdf } from "@/lib/token-pdf";

/** One day's Token as a landscape PDF (shared with management). Built on request from the same data the page shows. */
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/site-expense/token/[date]/pdf">) {
  const user = await requireUser();
  if (!canViewSiteExpenseToken(user)) {
    return NextResponse.json({ error: "You don't have permission to do this." }, { status: 403 });
  }

  const { date } = await params;
  if (!isValidIsoDate(date) || validateTokenDate(date, todayInIst()) !== null) {
    return NextResponse.json({ error: "Invalid date." }, { status: 400 });
  }

  const token = await getToken(date);
  const bytes = await generateTokenPdf({ date, view: token.view, payLabels: token.payLabels, sectionLabels: token.sectionLabels });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${tokenFileName(date)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
