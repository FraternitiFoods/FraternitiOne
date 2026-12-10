"use client";

import { useActionState } from "react";
import { saveSettingsAction, type FormState } from "../../actions";
import type { TulsiUserView } from "@/lib/tulsi/auth";
import { Card, Grid } from "../../_components/ui";

const ALERTS = [
  ["alertSignup", "New store signup"],
  ["alertRoyaltySummary", "Monthly royalty summary"],
  ["alertPayout", "Payout sent"],
  ["alertRenewal", "Renewal due in 6 months"],
  ["alertStoreClosed", "Store closed or on hold"],
] as const;

export function SettingsForm({ user }: { user: TulsiUserView }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettingsAction, {});
  return (
    <form action={action}>
      <Grid cols={2}>
        <Card title="Profile">
          <div className="flex flex-col gap-3">
            <label className="text-[12px] font-bold">
              Name
              <input name="name" type="text" defaultValue={user.name} required maxLength={80} className="mt-1 font-normal" />
            </label>
            <label className="text-[12px] font-bold">
              Email
              <input type="email" value={user.email} readOnly className="mt-1 font-normal" />
              <span className="mt-1 block text-[11px] font-normal text-[#5b665e]">Email cannot be changed in the demo.</span>
            </label>
            <label className="text-[12px] font-bold">
              Mobile
              <input name="mobile" type="tel" defaultValue={user.mobile} maxLength={20} placeholder="Mobile number" className="mt-1 font-normal" />
            </label>
            {state.error && <p role="alert" className="text-[13px] font-semibold text-(--t-rust)">{state.error}</p>}
            {state.ok && <p role="status" className="text-[13px] font-semibold text-(--t-green)">Saved.</p>}
            <button disabled={pending} className="rounded-[10px] bg-(--t-green) py-2.5 text-[13px] font-bold text-white disabled:opacity-60">
              {pending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </Card>
        <Card title="Alerts">
          <div className="flex flex-col gap-3.5 text-[13px]">
            {ALERTS.map(([key, label]) => (
              <label key={key} className="flex items-center gap-3">
                <input type="checkbox" name={key} defaultChecked={user[key]} className="h-4 w-4 accent-(--t-green)" />
                {label}
              </label>
            ))}
          </div>
        </Card>
      </Grid>
    </form>
  );
}
