"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LEAVE_LABEL, LEAVE_TYPES } from "@/lib/attendance/leave";
import type { ActionResult } from "../actions";
import { useAction } from "./use-action";

type Values = { type: string; half: string; from: string; to: string; reason: string };
const EMPTY: Values = { type: "CASUAL", half: "", from: "", to: "", reason: "" };
const box = "mt-0.5 block h-11 w-full rounded-lg border bg-background px-2 text-sm text-foreground";

/** Used by the employee ("My leave") and by Admin (with a person picker as `children`). The server checks everything again. */
export function LeaveForm({ submit, submitLabel, done, onDone, children, ready = true }: { submit: (v: Values) => Promise<ActionResult>; submitLabel: string; done: string; onDone: () => void; children?: ReactNode; ready?: boolean }) {
  const { pending, run } = useAction();
  const [v, setV] = useState(EMPTY);
  const set = (patch: Partial<Values>) => setV((cur) => ({ ...cur, ...patch }));
  const complete = ready && v.from !== "" && (v.half !== "" || v.to !== "") && v.reason.trim().length >= 3;
  return (
    <form className="w-full space-y-3 rounded-xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (complete) run(() => submit(v), done, onDone); }}>
      {children}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-muted-foreground">Type
          <select value={v.type} onChange={(e) => set({ type: e.target.value })} className={box}>{LEAVE_TYPES.map((t) => <option key={t} value={t}>{LEAVE_LABEL[t]}</option>)}</select>
        </label>
        <label className="text-xs text-muted-foreground">How long
          <select value={v.half} onChange={(e) => set({ half: e.target.value })} className={box}>
            <option value="">Full day(s)</option>
            <option value="FIRST">Half day: first half</option>
            <option value="SECOND">Half day: second half</option>
          </select>
        </label>
        <label className="text-xs text-muted-foreground">{v.half ? "Date" : "From"}
          <Input type="date" value={v.from} onChange={(e) => set({ from: e.target.value, ...(v.to === "" || v.to < e.target.value ? { to: e.target.value } : {}) })} className={box} required />
        </label>
        {!v.half && (
          <label className="text-xs text-muted-foreground">To (last day)
            <Input type="date" value={v.to} min={v.from} onChange={(e) => set({ to: e.target.value })} className={box} required />
          </label>
        )}
      </div>
      <label className="block text-xs text-muted-foreground">Reason
        <Input value={v.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} placeholder="Family function" className={box} required />
      </label>
      <div className="flex gap-2">
        <Button type="submit" className="h-11 px-5" disabled={pending || !complete}>{pending ? "Saving..." : submitLabel}</Button>
        <Button type="button" variant="outline" className="h-11 px-5" disabled={pending} onClick={onDone}>Close</Button>
      </div>
    </form>
  );
}
