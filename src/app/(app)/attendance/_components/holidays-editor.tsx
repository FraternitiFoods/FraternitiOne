"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AttGroup } from "@/lib/attendance/groups";
import { addHolidayAction, removeHolidayAction } from "../actions";

export function HolidaysEditor({ holidays, group = "SITE" }: { holidays: { dateKey: string; label: string }[]; group?: AttGroup }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dateKey, setDateKey] = useState("");
  const [label, setLabel] = useState("");

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string, after?: () => void) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(ok);
      after?.();
      router.refresh();
    });
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-medium">Holidays (Sundays are holidays automatically)</h2>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addHolidayAction(dateKey, label, group), "Holiday added.", () => { setDateKey(""); setLabel(""); }); }}>
        <Input type="date" aria-label="Date" value={dateKey} onChange={(e) => setDateKey(e.target.value)} className="w-40" required />
        <Input aria-label="Name" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Diwali" className="w-48" required maxLength={60} />
        <Button type="submit" disabled={pending}>Add</Button>
      </form>
      {holidays.length > 0 && (
        <ul className="divide-y text-sm">
          {holidays.map((h) => (
            <li key={h.dateKey} className="flex items-center justify-between py-1.5">
              <span>{h.dateKey} · {h.label}</span>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => removeHolidayAction(h.dateKey, group), "Holiday removed.")}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
