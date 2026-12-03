"use client";

import { useActionState } from "react";
import { updateTrackingSettings, type ActionState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Supervisor = { siteId: string; siteName: string; name: string; emails: string };
type Initial = {
  trackDispatcherName: string;
  trackDispatcherEmail: string;
  trackFollowUpEmail: string;
  trackCc: string;
  emailMode: "LOG_ONLY" | "LIVE";
  trackLinkDays: number;
  siteBrands: string;
};

export function TrackingSettingsForm({ initial, supervisors }: { initial: Initial; supervisors: Supervisor[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateTrackingSettings, undefined);
  return (
    <form action={action} className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Emails</h2>
        <div className="space-y-1.5">
          <Label htmlFor="emailMode">Sending mode</Label>
          <select id="emailMode" name="emailMode" defaultValue={initial.emailMode} className="h-8 w-full max-w-xs rounded-lg border border-input bg-transparent px-2.5 text-sm">
            <option value="LOG_ONLY">LOG ONLY (nothing is sent, safe)</option>
            <option value="LIVE">LIVE (real emails go out)</option>
          </select>
          <p className="text-xs text-muted-foreground">
            In LOG ONLY mode PO / reminder / delay-report mails are only recorded. Switch to LIVE only after the addresses below are right.
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Dispatcher &amp; follow-up</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="trackDispatcherName">Dispatcher name</Label>
            <Input id="trackDispatcherName" name="trackDispatcherName" defaultValue={initial.trackDispatcherName} maxLength={80} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trackDispatcherEmail">Dispatcher email</Label>
            <Input id="trackDispatcherEmail" name="trackDispatcherEmail" type="email" defaultValue={initial.trackDispatcherEmail} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trackFollowUpEmail">Follow-up person email (gets the daily delay report)</Label>
            <Input id="trackFollowUpEmail" name="trackFollowUpEmail" type="email" defaultValue={initial.trackFollowUpEmail} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trackCc">CC (comma separated)</Label>
            <Input id="trackCc" name="trackCc" defaultValue={initial.trackCc} />
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Site supervisors (get the receiving-form link)</h2>
        {supervisors.length === 0 && <p className="text-sm text-muted-foreground">No sites yet.</p>}
        <div className="space-y-2">
          {supervisors.map((s) => (
            <div key={s.siteId} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_2fr]">
              <input type="hidden" name="supSiteId" value={s.siteId} />
              <span className="text-sm font-medium">{s.siteName}</span>
              <Input name={`supName_${s.siteId}`} defaultValue={s.name} placeholder="Supervisor name" maxLength={80} aria-label={`Supervisor name for ${s.siteName}`} />
              <Input name={`supEmails_${s.siteId}`} defaultValue={s.emails} placeholder="email1, email2" aria-label={`Supervisor emails for ${s.siteName}`} />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Other</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="trackLinkDays">Form links stay valid for (days)</Label>
            <Input id="trackLinkDays" name="trackLinkDays" type="number" min={1} max={365} defaultValue={initial.trackLinkDays} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="siteBrands">Site brands (comma separated)</Label>
            <Input id="siteBrands" name="siteBrands" defaultValue={initial.siteBrands} />
            <p className="text-xs text-muted-foreground">Offered when adding a site; the Outlet ID is BRAND-LOCATION.</p>
          </div>
        </div>
      </section>

      {state?.error && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
      {state?.success && <p className="text-sm text-muted-foreground">Saved.</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}
