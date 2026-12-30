import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { PlaceGrid } from "../../_components/place-grid";

export default async function AttendanceSitesPage() {
  await requireAttendanceAdmin();
  const [sites, settings] = await Promise.all([
    db.site.findMany({ where: { isActive: true }, select: { id: true, name: true, attGeo: true }, orderBy: { name: "asc" } }),
    getAttendanceSettings(),
  ]);
  const missing = sites.filter((s) => !s.attGeo).length;
  return (
    <div className="space-y-3">
      {missing > 0 && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {missing} site(s) have no GPS point. Until one is set, attendance there gets the &quot;Site location not set&quot; flag.
          Stand on the site and press &quot;Set location&quot;.
        </p>
      )}
      <PlaceGrid
        kind="site"
        defaultRadiusM={settings.radiusDefaultM}
        items={sites.map((s) => ({
          id: s.id,
          name: s.name,
          geo: s.attGeo ? { lat: s.attGeo.lat, lng: s.attGeo.lng, radiusM: s.attGeo.radiusM, setByName: s.attGeo.setByName, setAt: s.attGeo.setAt.toISOString() } : null,
        }))}
      />
    </div>
  );
}
