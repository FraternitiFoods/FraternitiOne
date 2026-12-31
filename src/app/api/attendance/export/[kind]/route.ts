import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { db, ensureDbAwake } from "@/lib/db";
import { writeAuditEvent } from "@/lib/audit";
import { canAdminAttendance, canViewGroup } from "@/lib/attendance/access";
import { BREAKUP_HEADERS, decimalHours } from "@/lib/attendance/breakup";
import { getMonthGrid, getWorkersReport } from "@/lib/attendance/admin-data";
import { wording, type AttGroup } from "@/lib/attendance/groups";
import { isMonthKey } from "@/lib/attendance/admin-rules";
import { istDateKey } from "@/lib/attendance/rules";
import { buildCsv } from "@/lib/csv";

/** Admin (Management too for the company month): month grid or workers report as UTF-8 CSV (BOM + formula-safe cells via lib/csv). Each export is audit-logged. */
export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Login required", { status: 401 });
  const { kind } = await ctx.params;
  const url = new URL(req.url);
  const group: AttGroup = url.searchParams.get("group") === "COMPANY" ? "COMPANY" : "SITE";
  if (!(kind === "month" ? canViewGroup(user, group) : canAdminAttendance(user))) return new NextResponse("Forbidden", { status: 403 });
  const month = url.searchParams.get("month");
  const siteId = url.searchParams.get("site") || undefined;
  if (!isMonthKey(month)) return new NextResponse("month=YYYY-MM is required", { status: 400 });
  await ensureDbAwake();

  let csv: string;
  if (kind === "month") {
    const grid = await getMonthGrid(month, istDateKey(new Date()), siteId, { group });
    const company = group === "COMPANY";
    csv = buildCsv(
      [company ? "Employee" : "Supervisor", company ? "Offices" : "Sites", ...grid.dateKeys.map((k) => String(Number(k.slice(8)))), "Days present", "Late", "Absent", "To review", ...BREAKUP_HEADERS.map((h) => `${wording(group, h)} (hours)`), ...(company ? ["Work from home", "Casual leave", "Sick leave", "Unpaid leave"] : [])],
      grid.rows.map((r) => [r.name, r.sites, ...r.codes, r.totals.presentDays, r.totals.late, r.totals.absent, r.totals.toReview, ...(r.whereMin ?? []).map(decimalHours), ...(r.leave ? [r.leave.WFH, r.leave.CASUAL, r.leave.SICK, r.leave.UNPAID] : [])]),
    );
  } else if (kind === "workers") {
    if (!siteId) return new NextResponse("site is required", { status: 400 });
    const report = await getWorkersReport(month, siteId);
    if (!report) return new NextResponse("Site not found", { status: 404 });
    csv = buildCsv(["Worker", "Trade", "Contractor", "Present", "Half", "Absent", "Days"], report.perWorker.map((w) => [w.name, w.trade, w.contractor, w.present, w.half, w.absent, w.days]));
  } else {
    return new NextResponse("Not found", { status: 404 });
  }

  await writeAuditEvent(db, { actor: user, entityType: "AttExport", entityId: kind, action: "EXPORT", newValue: { group, month, placeId: siteId ?? null } });
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${group === "COMPANY" ? "company-" : ""}attendance-${kind}-${month}.csv"`, "Cache-Control": "private, no-store" },
  });
}
