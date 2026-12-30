"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { addEmails } from "@/lib/attendance/email-list";

export type EmailsValue = { emails: string[]; draft: string };

/** Address box: comma, Enter, space, paste or leaving the box turns the text into a card with a cross. Bad text stays, with an error. */
export function EmailChipsInput({ label, value, onChange, placeholder }: { label: string; value: EmailsValue; onChange: (v: EmailsValue) => void; placeholder: string }) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);

  function commit(text: string) {
    const r = addEmails(value.emails, text);
    setError(r.error);
    onChange({ emails: r.list, draft: r.rest });
  }

  function type(text: string) {
    if (/[\s,;]/.test(text)) return commit(text);
    setError(null);
    onChange({ ...value, draft: text });
  }

  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <div className={`flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border bg-background p-1.5 focus-within:ring-2 focus-within:ring-ring/50 ${error ? "border-destructive" : ""}`}>
        {value.emails.map((email) => (
          <span key={email} className="inline-flex max-w-full items-center gap-1 rounded-md border border-blue-200 bg-blue-50 py-0.5 pr-1 pl-2 text-sm text-blue-900">
            <span className="truncate">{email}</span>
            <button type="button" aria-label={`Remove ${email}`} onClick={() => onChange({ ...value, emails: value.emails.filter((e) => e !== email) })} className="rounded p-0.5 hover:bg-blue-200">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          inputMode="email"
          autoComplete="off"
          value={value.draft}
          placeholder={value.emails.length === 0 ? placeholder : "Add another"}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => type(e.target.value)}
          onBlur={() => value.draft && commit(value.draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(value.draft);
            } else if (e.key === "Backspace" && value.draft === "" && value.emails.length > 0) {
              onChange({ ...value, emails: value.emails.slice(0, -1) });
            }
          }}
          className="h-7 min-w-40 flex-1 bg-transparent px-1.5 text-sm outline-none"
        />
      </div>
      {error && <p id={`${id}-error`} className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}
