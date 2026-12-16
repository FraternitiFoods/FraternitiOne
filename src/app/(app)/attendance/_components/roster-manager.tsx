"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addWorkerAction, setWorkerActiveAction, updateWorkerAction } from "../worker-actions";
import { TRADES } from "@/lib/attendance/workers";

type W = { id: string; name: string; trade: string; contractor: string | null; active: boolean };
const field = "min-h-14 w-full rounded-xl border bg-background px-3 text-lg";

function WorkerForm({ initial, submitLabel, onSubmit, pending }: { initial?: W; submitLabel: string; pending: boolean; onSubmit: (v: { name: string; trade: string; contractor: string }) => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [trade, setTrade] = useState(initial?.trade ?? "");
  const [contractor, setContractor] = useState(initial?.contractor ?? "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ name, trade, contractor });
      }}
      className="space-y-3"
    >
      <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="नाम / Name" aria-label="Name" required maxLength={60} autoComplete="off" />
      <select className={field} value={trade} onChange={(e) => setTrade(e.target.value)} aria-label="Trade" required>
        <option value="">काम चुनो / Select trade</option>
        {TRADES.map((t) => <option key={t.value} value={t.value}>{t.hi} / {t.en}</option>)}
      </select>
      <input className={field} value={contractor} onChange={(e) => setContractor(e.target.value)} placeholder="ठेकेदार (optional) / Contractor" aria-label="Contractor" maxLength={60} autoComplete="off" />
      <button type="submit" disabled={pending} className="min-h-14 w-full rounded-xl bg-primary text-lg font-semibold text-primary-foreground disabled:opacity-60">{submitLabel}</button>
    </form>
  );
}

export function RosterManager({ siteId, workers }: { siteId: string; workers: W[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(workers.length === 0);
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error);
      toast.success(ok);
      after?.();
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {error && <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-base text-destructive" role="alert">{error}</p>}
      <ul className="space-y-3">
        {workers.map((w) => {
          const trade = TRADES.find((t) => t.value === w.trade);
          return (
            <li key={w.id} className={`space-y-3 rounded-2xl border bg-card p-4 ${w.active ? "" : "opacity-60"}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-lg font-semibold">{w.name}<span className="block text-sm font-normal text-muted-foreground">{trade?.hi ?? w.trade} / {trade?.en}{w.contractor ? ` · ${w.contractor}` : ""}{!w.active && " · बंद / Inactive"}</span></div>
                <div className="flex shrink-0 gap-2">
                  {w.active && <button type="button" className="min-h-12 rounded-xl border px-3 text-sm font-medium" onClick={() => setEditing(editing === w.id ? null : w.id)}>बदलो<span className="block text-[10px] font-normal">Edit</span></button>}
                  <button type="button" disabled={pending} className="min-h-12 rounded-xl border px-3 text-sm font-medium" onClick={() => run(() => setWorkerActiveAction(w.id, !w.active), w.active ? "Mazdoor hata diya." : "Mazdoor wapas joda.")}>
                    {w.active ? "हटाओ" : "वापस जोड़ो"}<span className="block text-[10px] font-normal">{w.active ? "Remove" : "Restore"}</span>
                  </button>
                </div>
              </div>
              {editing === w.id && (
                <WorkerForm initial={w} pending={pending} submitLabel="सेव करो / Save" onSubmit={(v) => run(() => updateWorkerAction(w.id, v), "Save ho gaya.", () => setEditing(null))} />
              )}
            </li>
          );
        })}
      </ul>

      {adding ? (
        <div className="space-y-3 rounded-2xl border-2 border-primary/40 bg-card p-4">
          <h2 className="text-lg font-semibold">नया मज़दूर<span className="block text-xs font-normal text-muted-foreground">New worker</span></h2>
          <WorkerForm pending={pending} submitLabel="जोड़ो / Add" onSubmit={(v) => run(() => addWorkerAction(siteId, v), "Mazdoor jud gaya.", () => setAdding(false))} />
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="min-h-16 w-full rounded-2xl bg-primary text-xl font-semibold text-primary-foreground">+ नया मज़दूर जोड़ो<span className="block text-sm font-normal">Add worker</span></button>
      )}
    </div>
  );
}
