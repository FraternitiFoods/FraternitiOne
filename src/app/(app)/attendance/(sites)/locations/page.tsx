import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { PlaceGrid } from "../../_components/place-grid";

/** Known places that are not sites. They only name where a tracked supervisor is; nobody can check in "to" them. */
export default async function AttendanceLocationsPage() {
  await requireAttendanceAdmin();
  const [places, settings] = await Promise.all([db.attPlace.findMany({ where: { isOffice: false }, orderBy: { name: "asc" } }), getAttendanceSettings()]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Office, warehouse and other known places. When a supervisor is at one of them, Live Map and Today show its name instead of the distance from the site.
      </p>
      <PlaceGrid
        kind="place"
        defaultRadiusM={settings.radiusDefaultM}
        items={places.map((p) => ({ id: p.id, name: p.name, geo: { lat: p.lat, lng: p.lng, radiusM: p.radiusM, setByName: p.setByName, setAt: p.setAt.toISOString() } }))}
      />
    </div>
  );
}
