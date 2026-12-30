import Link from "next/link";
import { db } from "@/lib/db";
import { requireAttendanceUser, canAdminAttendance } from "@/lib/attendance/access";
import { RosterManager } from "../../_components/roster-manager";

/** Worker list of one site: add, edit, remove. Supervisors only see their own sites; Admin any active site. */
export default async function AttendanceWorkersPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const user = await requireAttendanceUser();
  const admin = canAdminAttendance(user);
  const sites = await db.site.findMany({
    where: { isActive: true, ...(admin ? {} : { attSupervisors: { some: { userId: user.id } } }) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const { site } = await searchParams;
  const current = sites.find((s) => s.id === site) ?? sites[0];
  if (!current) return <p className="py-6 text-center">Abhi koi site assign nahi hui. Admin se baat karo.</p>;

  const workers = await db.attWorker.findMany({
    where: { siteId: current.id },
    select: { id: true, name: true, trade: true, contractor: true, active: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  return (
    <div className="space-y-4">
      <Link href="/attendance" className="flex min-h-12 items-center text-base font-medium text-primary">← वापस / Back</Link>
      <div>
        <h1 className="text-xl font-semibold">मज़दूर की लिस्ट</h1>
        <p className="text-sm text-muted-foreground">{current.name} · Workers list</p>
      </div>
      {sites.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => (
            <Link key={s.id} href={`/attendance/workers?site=${s.id}`} className={`min-h-12 content-center rounded-xl border px-4 text-base ${s.id === current.id ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{s.name}</Link>
          ))}
        </div>
      )}
      <RosterManager key={current.id} siteId={current.id} workers={workers} />
    </div>
  );
}
