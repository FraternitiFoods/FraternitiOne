"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hourLabel } from "@/lib/attendance/format";
import { FIRST_MAIL_HOUR, LAST_MAIL_HOUR } from "@/lib/attendance/mail-schedule";
import { saveAttendanceSettings, sendAttendanceTestMail } from "../actions";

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
  summaryEnabled: boolean;
  summaryHour: number;
  summaryEmails: string[];
  remindersEnabled: boolean;
  checkInReminderHour: number;
  checkOutReminderHour: number;
  accountsReportEnabled: boolean;
  accountsEmails: string[];
};

const HOURS = Array.from({ length: LAST_MAIL_HOUR - FIRST_MAIL_HOUR + 1 }, (_, i) => FIRST_MAIL_HOUR + i);
const toList = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

function HourSelect({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (hour: number) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))} className="block h-9 rounded-lg border bg-background px-2 text-sm">
        {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
      </select>
    </div>
  );
}

function EmailsBox({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (text: string) => void; placeholder: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={2} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded-lg border bg-background px-3 py-2 text-sm" />
    </div>
  );
}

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

export function SettingsForm({ initial, myEmail, noEmailNames }: { initial: Values; myEmail: string; noEmailNames: string[] }) {
  const [v, setV] = useState<Values>(initial);
  const [emailsText, setEmailsText] = useState(initial.summaryEmails.join("\n"));
  const [accountsText, setAccountsText] = useState(initial.accountsEmails.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((cur) => ({ ...cur, [k]: val }));

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await saveAttendanceSettings({ ...v, summaryEmails: toList(emailsText), accountsEmails: toList(accountsText) });
      if (!r.ok) return setError(r.error);
      toast.success("Settings saved.");
    });
  }

  function sendTest(kind: "SUMMARY" | "REMINDERS" | "ACCOUNTS") {
    setError(null);
    startTransition(async () => {
      const r = await sendAttendanceTestMail(kind);
      if (!r.ok) return setError(r.error);
      toast.success(`Test email sent to ${myEmail}.`);
    });
  }
  const testButton = (kind: "SUMMARY" | "REMINDERS" | "ACCOUNTS") => (
    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => sendTest(kind)}>
      Send test to me
    </Button>
  );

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

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Emails</legend>

        <div className="space-y-3 rounded-lg border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={v.summaryEnabled} onChange={(e) => set("summaryEnabled", e.target.checked)} />
            Daily report to owners: who came, in and out times, hours
          </label>
          <HourSelect id="summaryHour" label="Send at" value={v.summaryHour} onChange={(h) => set("summaryHour", h)} />
          <EmailsBox id="summaryEmails" label="Send to (one address per line; empty = nobody)" value={emailsText} onChange={setEmailsText} placeholder="owner@fraterniti.co.in" />
          {testButton("SUMMARY")}
        </div>

        <div className="space-y-3 rounded-lg border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={v.remindersEnabled} onChange={(e) => set("remindersEnabled", e.target.checked)} />
            Reminders to supervisors who have not checked in / out yet
          </label>
          <div className="flex flex-wrap gap-4">
            <HourSelect id="checkInReminderHour" label="Check in reminder" value={v.checkInReminderHour} onChange={(h) => set("checkInReminderHour", h)} />
            <HourSelect id="checkOutReminderHour" label="Check out reminder" value={v.checkOutReminderHour} onChange={(h) => set("checkOutReminderHour", h)} />
          </div>
          <p className="text-xs text-muted-foreground">No check in reminder on Sundays and holidays.</p>
          {noEmailNames.length > 0 && <p className="text-xs text-amber-700">No email set, so no reminder goes to: {noEmailNames.join(", ")}. Add it in Users &gt; Edit.</p>}
          {testButton("REMINDERS")}
        </div>

        <div className="space-y-3 rounded-lg border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={v.accountsReportEnabled} onChange={(e) => set("accountsReportEnabled", e.target.checked)} />
            Monthly report to Accounts: on the 1st at 9 AM, about the month before
          </label>
          <EmailsBox id="accountsEmails" label="Send to (one address per line)" value={accountsText} onChange={setAccountsText} placeholder="accounts@fraterniti.co.in" />
          {testButton("ACCOUNTS")}
        </div>
      </fieldset>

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
      </div>
    </form>
  );
}
