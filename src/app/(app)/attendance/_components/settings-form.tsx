"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAttendanceSettings, sendAttendanceTestSummary } from "../actions";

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
  summaryEmails: string[];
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

export function SettingsForm({ initial }: { initial: Values }) {
  const [v, setV] = useState<Values>(initial);
  const [emailsText, setEmailsText] = useState(initial.summaryEmails.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((cur) => ({ ...cur, [k]: val }));
  const emailList = () => emailsText.split(/[\s,;]+/).filter(Boolean);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await saveAttendanceSettings({ ...v, summaryEmails: emailList() });
      if (!r.ok) return setError(r.error);
      toast.success("Settings saved.");
    });
  }

  function sendTest() {
    setError(null);
    startTransition(async () => {
      const r = await sendAttendanceTestSummary();
      if (!r.ok) return setError(r.error);
      toast.success("Test email sent. Check the inbox.");
    });
  }

  return (
    <form onSubmit={save} className="space-y-5 rounded-xl border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="shiftStart">Shift start (HH:MM)</Label>
          <Input id="shiftStart" value={v.shiftStart} onChange={(e) => set("shiftStart", e.target.value)} placeholder="09:30" />
        </div>
        {NUMBERS.map((n) => (
          <div key={n.key} className="space-y-1">
            <Label htmlFor={n.key}>{n.label}</Label>
            <Input id={n.key} type="number" step="any" value={v[n.key] as number} onChange={(e) => set(n.key, Number(e.target.value) as never)} />
          </div>
        ))}
      </div>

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

      <div className="space-y-1">
        <Label htmlFor="summaryEmails">Daily summary email (one address per line; sent at 2 AM with yesterday&apos;s attendance)</Label>
        <textarea
          id="summaryEmails"
          rows={3}
          value={emailsText}
          onChange={(e) => setEmailsText(e.target.value)}
          placeholder="admin@fraterniti.co.in"
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-2">
        {SWITCHES.map((s) => (
          <label key={s.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={v[s.key] as boolean} onChange={(e) => set(s.key, e.target.checked as never)} />
            {s.label}
          </label>
        ))}
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save settings"}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={sendTest}>
          Send test email (to the saved list)
        </Button>
      </div>
    </form>
  );
}
