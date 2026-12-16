import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getReviewQueue } from "@/lib/attendance/admin-data";
import { DayTable } from "../_components/day-table";
import { ReviewActions } from "../_components/review-actions";

export default async function AttendanceReviewPage() {
  await requireAttendanceAdmin();
  const rows = await getReviewQueue();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Ye din flags ki wajah se check hone baaki hain ({rows.length}). Approve, Reject (karan ke saath) ya Manual entry (times + karan). Har faisla audit log mein jaata hai.</p>
      <DayTable rows={rows} showDate actions={(r) => <ReviewActions dayId={r.id} userId={r.userId} siteId={r.siteId} dateKey={r.dateKey} />} />
    </div>
  );
}
