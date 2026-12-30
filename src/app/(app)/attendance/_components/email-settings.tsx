"use client";

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { addEmails } from "@/lib/attendance/email-list";
import { hourLabel } from "@/lib/attendance/format";
import { wording, type AttGroup } from "@/lib/attendance/groups";
import type { MailCard } from "@/lib/attendance/input";
import { FIRST_MAIL_HOUR, LAST_MAIL_HOUR } from "@/lib/attendance/mail-schedule";
import { saveAttendanceMailSettings, sendAttendanceTestMail } from "../actions";
import { EmailChipsInput } from "./email-chips-input";
import { SaveButton } from "./save-button";

export type MailValues = {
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

type CardProps<T> = {
  card: MailCard;
  title: string;
  initial: T;
  /** The on/off field of this card. */
  enabledKey: keyof T;
  /** The address list field, for the cards that have one. */
  emails?: { key: keyof T; label: string; placeholder: string };
  myEmail: string;
  group: AttGroup;
  children?: (v: T, set: (patch: Partial<T>) => void) => ReactNode;
};

/** One email: its own values, its own Save (only this card's fields are written) and its own test button. */
function MailCardForm<T extends Partial<MailValues>>({ card, title, initial, enabledKey, emails, myEmail, group, children }: CardProps<T>) {
  const [saved, setSaved] = useState(initial);
  const [v, setV] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<T>) => setV((cur) => ({ ...cur, ...patch }));
  const dirty = draft.trim() !== "" || JSON.stringify(v) !== JSON.stringify(saved);

  function save() {
    setError(null);
    let next = v;
    if (emails) {
      // An address still being typed counts too; a bad one stops the save instead of being dropped silently.
      const r = addEmails(v[emails.key] as string[], draft);
      if (r.error) return setError(`${r.rest}: ${r.error}`);
      next = { ...v, [emails.key]: r.list };
      setV(next);
      setDraft("");
    }
    startTransition(async () => {
      const r = await saveAttendanceMailSettings(card, next, group);
      if (!r.ok) return setError(r.error);
      setSaved(next);
      toast.success("Saved.");
    });
  }

  function sendTest() {
    setError(null);
    startTransition(async () => {
      const r = await sendAttendanceTestMail(card, group);
      if (!r.ok) return setError(r.error);
      toast.success(`Test email sent to ${myEmail}.`);
    });
  }

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4" checked={v[enabledKey] as boolean} onChange={(e) => set({ [enabledKey]: e.target.checked } as Partial<T>)} />
        {title}
      </label>
      {children?.(v, set)}
      {emails && (
        <EmailChipsInput
          label={emails.label}
          placeholder={emails.placeholder}
          value={{ emails: v[emails.key] as string[], draft }}
          onChange={(x) => {
            set({ [emails.key]: x.emails } as Partial<T>);
            setDraft(x.draft);
          }}
        />
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <SaveButton dirty={dirty} pending={pending} onClick={save} />
        <Button type="button" variant="outline" disabled={pending} onClick={sendTest}>Send test to me</Button>
      </div>
    </div>
  );
}

export function EmailSettings({ initial, myEmail, noEmailNames, group = "SITE" }: { initial: MailValues; myEmail: string; noEmailNames: string[]; group?: AttGroup }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-sm font-medium">Emails</h2>
      <MailCardForm
        card="SUMMARY"
        title="Daily report to owners: who came, in and out times, hours"
        initial={{ summaryEnabled: initial.summaryEnabled, summaryHour: initial.summaryHour, summaryEmails: initial.summaryEmails }}
        enabledKey="summaryEnabled"
        emails={{ key: "summaryEmails", label: "Send to (press comma or Enter after each address; empty = nobody)", placeholder: "owner@fraterniti.co.in" }}
        myEmail={myEmail}
        group={group}
      >
        {(v, set) => <HourSelect id="summaryHour" label="Send at" value={v.summaryHour} onChange={(summaryHour) => set({ summaryHour })} />}
      </MailCardForm>
      <MailCardForm
        card="REMINDERS"
        title={wording(group, "Reminders to supervisors who have not checked in / out yet")}
        initial={{ remindersEnabled: initial.remindersEnabled, checkInReminderHour: initial.checkInReminderHour, checkOutReminderHour: initial.checkOutReminderHour }}
        enabledKey="remindersEnabled"
        myEmail={myEmail}
        group={group}
      >
        {(v, set) => (
          <>
            <div className="flex flex-wrap gap-4">
              <HourSelect id="checkInReminderHour" label="Check in reminder" value={v.checkInReminderHour} onChange={(checkInReminderHour) => set({ checkInReminderHour })} />
              <HourSelect id="checkOutReminderHour" label="Check out reminder" value={v.checkOutReminderHour} onChange={(checkOutReminderHour) => set({ checkOutReminderHour })} />
            </div>
            <p className="text-xs text-muted-foreground">No check in reminder on Sundays and holidays.</p>
            {noEmailNames.length > 0 && <p className="text-xs text-amber-700">No email set, so no reminder goes to: {noEmailNames.join(", ")}. Add it in Users &gt; Edit.</p>}
          </>
        )}
      </MailCardForm>
      <MailCardForm
        card="ACCOUNTS"
        title="Monthly report to Accounts: on the 1st at 9 AM, about the month before"
        initial={{ accountsReportEnabled: initial.accountsReportEnabled, accountsEmails: initial.accountsEmails }}
        enabledKey="accountsReportEnabled"
        emails={{ key: "accountsEmails", label: "Send to (press comma or Enter after each address)", placeholder: "accounts@fraterniti.co.in" }}
        myEmail={myEmail}
        group={group}
      />
    </section>
  );
}
