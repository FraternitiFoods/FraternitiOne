import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getReviewQueue } from "@/lib/attendance/admin-data";
import { DayTable } from "../_components/day-table";
import { ReviewActions } from "../_components/review-actions";

export default async function AttendanceReviewPage() {
  await requireAttendanceAdmin();
  const rows = await getReviewQueue();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">These days are waiting for review because of flags ({rows.length}). Approve, Reject (with a reason) or make a Manual entry (times + reason). Every decision is saved in the audit log.</p>
      <DayTable rows={rows} showDate actions={(r) => <ReviewActions dayId={r.id} userId={r.userId} siteId={r.siteId} dateKey={r.dateKey} />} />
    </div>
  );
}
