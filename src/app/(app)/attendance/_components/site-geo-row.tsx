"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveSiteGeo } from "../actions";

type Geo = { lat: number; lng: number; radiusM: number; setByName: string; setAt: string };
type Fix = { lat: number; lng: number; accuracyM: number };

/** One site: GPS status, "Use current location" (explicit tap only, one reading, no background tracking) and radius. */
export function SiteGeoRow({ siteId, siteName, geo, defaultRadiusM }: { siteId: string; siteName: string; geo: Geo | null; defaultRadiusM: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [radius, setRadius] = useState(String(geo?.radiusM ?? defaultRadiusM));
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function locate() {
    setError(null);
    if (!("geolocation" in navigator)) return setError("Is browser mein location available nahi hai.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy });
      },
      (e) => {
        setLocating(false);
        setError(e.code === e.PERMISSION_DENIED ? "Location band hai. Phone/browser settings mein Location ON karo." : "Location nahi mili. Khuli jagah jaakar dobara try karo.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  function save() {
    if (!fix) return;
    setError(null);
    startTransition(async () => {
      const r = await saveSiteGeo({ siteId, ...fix, radiusM: radius });
      if (!r.ok) return setError(r.error);
      toast.success(`${siteName}: location save ho gayi.`);
      setFix(null);
      router.refresh();
    });
  }

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{siteName}</div>
        {geo ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">GPS set · {geo.radiusM} m</span>
        ) : (
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">GPS not set</span>
        )}
      </div>
      {geo && (
        <p className="text-xs text-muted-foreground">
          {geo.lat.toFixed(5)}, {geo.lng.toFixed(5)} · {geo.setByName}, {new Date(geo.setAt).toLocaleDateString("en-IN")}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Button type="button" variant="outline" onClick={locate} disabled={locating || pending}>
          {locating ? "Location le rahe hain..." : "Use current location"}
        </Button>
        <label className="text-xs text-muted-foreground">
          Radius (m)
          <Input type="number" inputMode="numeric" min={100} max={500} value={radius} onChange={(e) => setRadius(e.target.value)} className="mt-0.5 w-24" />
        </label>
        {fix && (
          <Button type="button" onClick={save} disabled={pending}>
            {pending ? "Saving..." : `Save (accuracy ${Math.round(fix.accuracyM)} m)`}
          </Button>
        )}
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
