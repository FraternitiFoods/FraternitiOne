import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { SiteGeoRow } from "../_components/site-geo-row";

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
          Stand on the site and press &quot;Use current location&quot;.
        </p>
      )}
      <ul className="divide-y rounded-xl border bg-card">
        {sites.map((s) => (
          <SiteGeoRow
            key={s.id}
            siteId={s.id}
            siteName={s.name}
            geo={s.attGeo ? { lat: s.attGeo.lat, lng: s.attGeo.lng, radiusM: s.attGeo.radiusM, setByName: s.attGeo.setByName, setAt: s.attGeo.setAt.toISOString() } : null}
            defaultRadiusM={settings.radiusDefaultM}
          />
        ))}
      </ul>
    </div>
  );
}
