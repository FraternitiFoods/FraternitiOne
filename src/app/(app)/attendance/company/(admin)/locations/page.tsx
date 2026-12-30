import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { PlaceGrid } from "../../../_components/place-grid";

export default async function CompanyLocationsPage() {
  await requireAttendanceAdmin();
  const [places, settings] = await Promise.all([db.attPlace.findMany({ where: { isOffice: false }, orderBy: { name: "asc" } }), getAttendanceSettings("COMPANY")]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Warehouse, vendor and other known places. Live Map shows their name instead of a distance. This list is shared with the Sites side.</p>
      <PlaceGrid
        kind="place"
        defaultRadiusM={settings.radiusDefaultM}
        items={places.map((p) => ({ id: p.id, name: p.name, geo: { lat: p.lat, lng: p.lng, radiusM: p.radiusM, setByName: p.setByName, setAt: p.setAt.toISOString() } }))}
      />
    </div>
  );
}
