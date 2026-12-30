"use client";

import { useState, useTransition } from "react";
import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveMapsLinkAction, type ActionResult } from "../actions";
import { SaveButton } from "./save-button";

/** `accuracyM` null = pasted from a link, not read from GPS. */
export type NewPoint = { lat: number; lng: number; accuracyM: number | null };
export type LocationValues = { name: string; radiusM: string; point: NewPoint | null };

type Props = {
  /** Null = the name cannot be changed here (a site). */
  name: string | null;
  hasPoint: boolean;
  radiusM: number;
  onSave: (v: LocationValues) => Promise<ActionResult>;
  onDone: () => void;
};

/** Point (one GPS reading on an explicit tap, or a pasted Maps link), radius and, for Other Locations, the name. */
export function LocationForm({ name, hasPoint, radiusM, onSave, onDone }: Props) {
  const [pending, startTransition] = useTransition();
  const [newName, setNewName] = useState(name ?? "");
  const [radius, setRadius] = useState(String(radiusM));
  const [point, setPoint] = useState<NewPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const changed = point !== null || radius !== String(radiusM) || (name !== null && newName.trim() !== name);
  const ready = (hasPoint || point !== null) && (name === null || newName.trim() !== "");

  function locate() {
    setError(null);
    if (!("geolocation" in navigator)) return setError("Location is not available in this browser.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setPoint({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy });
      },
      (e) => {
        setLocating(false);
        setError(e.code === e.PERMISSION_DENIED ? "Location is blocked. Turn Location ON in the phone/browser settings." : "Could not get the location. Move to an open area and try again.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  function checkLink() {
    setError(null);
    startTransition(async () => {
      const r = await resolveMapsLinkAction(link);
      if (!r.ok) return setError(r.error);
      setPoint({ lat: r.lat, lng: r.lng, accuracyM: null });
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const r = await onSave({ name: newName, radiusM: radius, point });
      if (!r.ok) return setError(r.error);
      onDone();
    });
  }

  return (
    <div className="space-y-3 rounded-lg bg-muted/50 p-3">
      {name !== null && (
        <label className="block text-xs text-muted-foreground">
          Name
          <Input value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="Head Office" className="mt-0.5 bg-background" />
        </label>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Button type="button" variant="outline" onClick={locate} disabled={locating || pending}>
          <LocateFixed /> {locating ? "Getting location..." : "Use current location"}
        </Button>
        <label className="text-xs text-muted-foreground">
          Radius (m, 100-500)
          <Input type="number" inputMode="numeric" min={100} max={500} value={radius} onChange={(e) => setRadius(e.target.value)} className="mt-0.5 w-28 bg-background" />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
          Or paste a Google Maps link / &quot;lat, lng&quot;
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://maps.app.goo.gl/... or 22.7196, 75.8577" className="mt-0.5 bg-background" />
        </label>
        <Button type="button" variant="outline" onClick={checkLink} disabled={pending || link.trim() === ""}>Check link</Button>
      </div>
      {point && (
        <p className="rounded-md bg-blue-50 px-2 py-1.5 text-sm text-blue-900">
          New point: {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
          {point.accuracyM !== null && ` (accuracy ${Math.round(point.accuracyM)} m)`} ·{" "}
          <a href={`https://www.google.com/maps?q=${point.lat},${point.lng}`} target="_blank" rel="noopener noreferrer" className="underline">View in Maps</a>
        </p>
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex gap-2">
        <SaveButton dirty={changed && ready} pending={pending} onClick={save} />
        <Button type="button" variant="outline" disabled={pending} onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}
