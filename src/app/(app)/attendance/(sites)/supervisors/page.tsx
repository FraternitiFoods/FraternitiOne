import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { AddSupervisorForm } from "../../_components/add-supervisor-form";
import { SupervisorRow } from "../../_components/supervisor-row";

export default async function AttendanceSupervisorsPage() {
  await requireAttendanceAdmin();
  const [sites, supervisors] = await Promise.all([
    db.site.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.user.findMany({
      where: { role: "SITE_SUPERVISOR" },
      select: { id: true, name: true, username: true, isActive: true, isTestSupervisor: true, deviceBoundAt: true, attSites: { select: { siteId: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <div className="space-y-5">
      <AddSupervisorForm sites={sites} />
      {supervisors.length === 0 ? (
        <p className="text-sm text-muted-foreground">No supervisors yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {supervisors.map((s) => (
            <SupervisorRow
              key={s.id}
              id={s.id}
              name={s.name}
              mobile={s.username ?? ""}
              isActive={s.isActive}
              isTest={s.isTestSupervisor}
              phoneBound={!!s.deviceBoundAt}
              siteIds={s.attSites.map((x) => x.siteId)}
              sites={sites}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
