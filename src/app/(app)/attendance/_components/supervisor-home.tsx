import { db } from "@/lib/db";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { dbDateOf, istClock, nextAction, openWindow } from "@/lib/attendance/rules";
import { editableDateKeys, type Mark } from "@/lib/attendance/workers";
import { findActiveDay, statusesForDay } from "@/lib/attendance/day-state";
import { AttendanceHome } from "./attendance-home";

/**
 * The supervisor's one screen (server side: loads the day, windows, sites, workers). `allSites` is only for an Admin
 * testing with the "adminCanMark" setting on: all active sites instead of assigned ones.
 */
export async function SupervisorHome({ userId, name, allSites = false }: { userId: string; name: string; allSites?: boolean }) {
  const now = new Date();
  const dates = editableDateKeys(now);
  const [sites, settings, day, lastDay, workers] = await Promise.all([
    db.site.findMany({ where: { isActive: true, ...(allSites ? {} : { attSupervisors: { some: { userId } } }) }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getAttendanceSettings(),
    findActiveDay(userId, now), // today's day, or a night-shift day still open from before midnight
    db.attDay.findFirst({ where: { userId }, orderBy: { date: "desc" }, select: { siteId: true } }),
    db.attWorker.findMany({
      where: { active: true, site: { isActive: true, ...(allSites ? {} : { attSupervisors: { some: { userId } } }) } },
      select: { id: true, siteId: true, name: true, trade: true, contractor: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const markRows = await db.attWorkerMark.findMany({
    where: { workerId: { in: workers.map((w) => w.id) }, date: { in: [dbDateOf(dates.today), dbDateOf(dates.yesterday)] } },
    select: { workerId: true, date: true, status: true },
  });
  const marks: { today: Record<string, Mark>; yesterday: Record<string, Mark> } = { today: {}, yesterday: {} };
  for (const m of markRows) marks[m.date.toISOString().slice(0, 10) === dates.today ? "today" : "yesterday"][m.workerId] = m.status;

  if (sites.length === 0) {
    return (
      <div className="space-y-3 py-2">
        <div className="text-xl font-semibold">नमस्ते, {name}</div>
        <div className="rounded-2xl border bg-card p-5">
          <div className="text-lg font-medium">अभी कोई साइट नहीं मिली</div>
          <p className="mt-1 text-sm text-muted-foreground">Abhi koi site assign nahi hui. Admin se baat karo. / No site assigned yet. Please contact Admin.</p>
        </div>
      </div>
    );
  }

  // Presence windows are worked out here, on read, from the settings and the day's events (no cron involved).
  const open = day && day.checkInAt && !day.checkOutAt ? openWindow((await statusesForDay(day, settings.presenceWindows, now)).statuses) : null;
  const defaultSiteId = [day?.siteId, lastDay?.siteId].find((id) => id && sites.some((s) => s.id === id)) ?? sites[0].id;
  return (
    <AttendanceHome
      name={name}
      sites={sites}
      defaultSiteId={defaultSiteId}
      action={nextAction(day, !!open)}
      windowLabel={open ? `${open.start} - ${open.end}` : null}
      checkInTime={day?.checkInAt ? istClock(day.checkInAt) : null}
      checkInAtIso={day?.checkInAt ? day.checkInAt.toISOString() : null}
      checkOutTime={day?.checkOutAt ? istClock(day.checkOutAt) : null}
      selfieRequired={settings.selfieRequired}
      tracked={settings.liveTrackingEnabled && !allSites}
      workers={workers}
      marks={marks}
      dates={dates}
    />
  );
}
