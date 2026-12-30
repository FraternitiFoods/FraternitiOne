"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PRESENCE_CHECKS_ENABLED } from "@/lib/attendance/settings-shape";
import { wording, type AttGroup } from "@/lib/attendance/groups";
import { saveAttendanceSettings } from "../actions";
import { SaveButton } from "./save-button";

type Win = { start: string; end: string };
type Values = {
  shiftStart: string;
  lateAfterMinutes: number;
  halfDayMinHours: number;
  fullDayMinHours: number;
  radiusDefaultM: number;
  weakGpsAccuracyM: number;
  photoRetentionDays: number;
  selfieRequired: boolean;
  deviceLock: boolean;
  allowWithoutLocation: boolean;
  adminCanMark: boolean;
  liveTrackingEnabled: boolean;
  presenceWindows: Win[];
};

const NUMBERS: { key: keyof Values; label: string }[] = [
  { key: "lateAfterMinutes", label: "Count as late after (minutes past shift start)" },
  { key: "halfDayMinHours", label: "Minimum hours for a half day" },
  { key: "fullDayMinHours", label: "Minimum hours for a full day" },
  { key: "radiusDefaultM", label: "Default site radius (metres, 100-500)" },
  { key: "weakGpsAccuracyM", label: "Weak GPS when accuracy is worse than (metres)" },
  { key: "photoRetentionDays", label: "Keep photos for (days)" },
];

const SWITCHES: { key: keyof Values; label: string }[] = [
  { key: "selfieRequired", label: "Selfie required" },
  { key: "deviceLock", label: "One supervisor = one phone (device lock)" },
  { key: "allowWithoutLocation", label: "Allow saving without location (flagged)" },
  { key: "adminCanMark", label: "Admin can also mark attendance (for testing)" },
  { key: "liveTrackingEnabled", label: "Live location tracking from Check In to Check Out (supervisors must use the Android app; Admin sees the Live Map; email alert after 20 min of silence)" },
];

/** Settings that mean nothing on the company side: late is simply "after the come-in time", and an Admin tests by switching themselves ON as an employee. */
const NOT_FOR_COMPANY: (keyof Values)[] = ["lateAfterMinutes", "adminCanMark"];

export function SettingsForm({ initial, group = "SITE" }: { initial: Values; group?: AttGroup }) {
  const company = group === "COMPANY";
  const shown = (x: { key: keyof Values }) => !company || !NOT_FOR_COMPANY.includes(x.key);
  const [v, setV] = useState<Values>(initial);
  const [saved, setSaved] = useState<Values>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((cur) => ({ ...cur, [k]: val }));

  const dirty = JSON.stringify(v) !== JSON.stringify(saved);

  function save() {
    setError(null);
    const { presenceWindows, ...rest } = v;
    startTransition(async () => {
      const r = await saveAttendanceSettings(PRESENCE_CHECKS_ENABLED ? { ...rest, presenceWindows } : rest, group);
      if (!r.ok) return setError(r.error);
      setSaved(v);
      toast.success("Settings saved.");
    });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (dirty && !pending) save(); }} className="space-y-5 rounded-xl border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="shiftStart">{company ? "Come in by (HH:MM), later counts as late" : "Shift start (HH:MM)"}</Label>
          <Input id="shiftStart" value={v.shiftStart} onChange={(e) => set("shiftStart", e.target.value)} placeholder="09:30" />
        </div>
        {NUMBERS.filter(shown).map((n) => (
          <div key={n.key} className="space-y-1">
            <Label htmlFor={n.key}>{wording(group, n.label)}</Label>
            <Input id={n.key} type="number" step="any" value={v[n.key] as number} onChange={(e) => set(n.key, Number(e.target.value) as never)} />
          </div>
        ))}
      </div>

      {PRESENCE_CHECKS_ENABLED && (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Presence check windows (IST)</legend>
        {v.presenceWindows.map((w, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input aria-label="Start" value={w.start} onChange={(e) => set("presenceWindows", v.presenceWindows.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} className="w-24" placeholder="12:00" />
            <span>-</span>
            <Input aria-label="End" value={w.end} onChange={(e) => set("presenceWindows", v.presenceWindows.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} className="w-24" placeholder="13:30" />
            <Button type="button" variant="outline" size="sm" onClick={() => set("presenceWindows", v.presenceWindows.filter((_, j) => j !== i))}>
              Remove
            </Button>
          </div>
        ))}
        {v.presenceWindows.length < 4 && (
          <Button type="button" variant="outline" size="sm" onClick={() => set("presenceWindows", [...v.presenceWindows, { start: "", end: "" }])}>
            + Window
          </Button>
        )}
      </fieldset>
      )}

      <div className="space-y-2">
        {SWITCHES.filter(shown).map((s) => (
          <label key={s.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={v[s.key] as boolean} onChange={(e) => set(s.key, e.target.checked as never)} />
            {wording(group, s.label)}
          </label>
        ))}
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <SaveButton dirty={dirty} pending={pending} onClick={save}>Save settings</SaveButton>
      </div>
    </form>
  );
}
