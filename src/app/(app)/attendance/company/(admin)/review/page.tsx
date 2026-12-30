import { requireCompanyViewer } from "@/lib/attendance/access";
import { getReviewQueue } from "@/lib/attendance/admin-data";
import { COMPANY_ATTENDANCE_PATH } from "@/lib/role-access";
import { DayTable } from "../../../_components/day-table";
import { ReviewActions } from "../../../_components/review-actions";
import { ShowTest } from "../../../_components/show-test";

export default async function CompanyReviewPage({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  const { canEdit } = await requireCompanyViewer();
  const includeTest = (await searchParams).test === "1";
  const rows = await getReviewQueue(100, { includeTest, group: "COMPANY" });
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        These days have a flag, for example a check in away from the office ({rows.length}).{canEdit ? " Approve, Reject (with a reason) or make a Manual entry." : " Only Admin can decide."}
      </p>
      <ShowTest path={`${COMPANY_ATTENDANCE_PATH}/review`} params={{}} on={includeTest} />
      <DayTable rows={rows} showDate group="COMPANY" actions={canEdit ? (r) => <ReviewActions dayId={r.id} userId={r.userId} siteId={r.siteId} dateKey={r.dateKey} group="COMPANY" /> : undefined} />
    </div>
  );
}
