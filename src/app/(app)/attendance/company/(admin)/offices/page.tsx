import { db } from "@/lib/db";
import { requireAttendanceAdmin } from "@/lib/attendance/access";
import { getAttendanceSettings } from "@/lib/attendance/settings";
import { PlaceGrid } from "../../../_components/place-grid";

export default async function CompanyOfficesPage() {
  await requireAttendanceAdmin();
  const [places, settings] = await Promise.all([db.attPlace.findMany({ where: { isOffice: true }, orderBy: { name: "asc" } }), getAttendanceSettings("COMPANY")]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Places where employees check in. A check in outside the radius is still saved, but flagged and sent to Review.</p>
      <PlaceGrid
        kind="office"
        defaultRadiusM={settings.radiusDefaultM}
        items={places.map((p) => ({ id: p.id, name: p.name, geo: { lat: p.lat, lng: p.lng, radiusM: p.radiusM, setByName: p.setByName, setAt: p.setAt.toISOString() } }))}
      />
    </div>
  );
}
