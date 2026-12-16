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
          {missing} site(s) ka GPS point set nahi hai. Jab tak set nahi hoga, wahan ki attendance par &quot;Site location not set&quot; flag lagega.
          Site par khade hokar &quot;Use current location&quot; dabao.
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
