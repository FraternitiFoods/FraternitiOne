import type { ReactNode } from "react";
import { requireCompanyViewer } from "@/lib/attendance/access";
import { countPendingReview } from "@/lib/attendance/admin-data";
import { countPendingLeave } from "@/lib/attendance/leave-data";
import { isCompanyEmployee } from "@/lib/role-access";
import { GroupSwitch } from "../../_components/group-switch";
import { CompanyNav } from "../_components/company-nav";

export default async function CompanyAdminLayout({ children }: { children: ReactNode }) {
  const { user, canEdit } = await requireCompanyViewer();
  const [review, leave] = await Promise.all([countPendingReview("COMPANY"), countPendingLeave()]);
  return (
    <div>
      <header className="mb-5 rounded-2xl border bg-card px-4 pt-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:pr-20">
          <div>
            <h1 className="text-xl font-semibold">Company Attendance</h1>
            <p className="text-sm text-muted-foreground">Office employees: attendance, leave and offices.{canEdit ? "" : " View only."}</p>
          </div>
          {canEdit && <GroupSwitch group="COMPANY" />}
        </div>
        <CompanyNav canEdit={canEdit} showSelf={isCompanyEmployee(user)} review={review} leave={leave} />
      </header>
      {children}
    </div>
  );
}
