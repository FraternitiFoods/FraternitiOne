"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { markAllPresentAction, markWorkerAction } from "../worker-actions";
import { summarize, TRADES, type Mark } from "@/lib/attendance/workers";

export type WorkerRow = { id: string; siteId: string; name: string; trade: string; contractor: string | null };
type Marks = Record<string, Mark | undefined>;
type Props = {
  siteId: string;
  workers: WorkerRow[];
  marks: { today: Marks; yesterday: Marks };
  dates: { today: string; yesterday: string };
};

const BUTTONS: { mark: Mark; hi: string; en: string; on: string }[] = [
  { mark: "PRESENT", hi: "हाज़िर", en: "Present", on: "bg-emerald-600 text-white border-emerald-600" },
  { mark: "HALF", hi: "आधा", en: "Half", on: "bg-amber-500 text-white border-amber-500" },
  { mark: "ABSENT", hi: "गैरहाज़िर", en: "Absent", on: "bg-red-600 text-white border-red-600" },
];

/** "Workers aaj": the supervisor ticks Present / Half / Absent for each worker. Tap the chosen button again to clear it. */
export function WorkersCard({ siteId, workers, marks, dates }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [day, setDay] = useState<"today" | "yesterday">("today");
  const [local, setLocal] = useState(marks);
  const list = workers.filter((w) => w.siteId === siteId);
  const dateKey = dates[day];
  const current = local[day];
  const sum = summarize(list.map((w) => current[w.id]));

  function setMark(workerId: string, next: Mark | undefined) {
    const before = local;
    setLocal({ ...local, [day]: { ...local[day], [workerId]: next } });
    startTransition(async () => {
      const r = await markWorkerAction(workerId, dateKey, next ?? null);
      if (!r.ok) {
        setLocal(before);
        toast.error(r.error);
      } else router.refresh();
    });
  }

  function allPresent() {
    const before = local;
    const filled: Marks = { ...current };
    for (const w of list) filled[w.id] ??= "PRESENT";
    setLocal({ ...local, [day]: filled });
    startTransition(async () => {
      const r = await markAllPresentAction(siteId, dateKey);
      if (!r.ok) {
        setLocal(before);
        toast.error(r.error);
      } else router.refresh();
    });
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4" aria-label="Workers">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">मज़दूर की हाज़िरी</h2>
          <p className="text-xs text-muted-foreground">Workers attendance</p>
        </div>
        <Link href={`/attendance/workers?site=${siteId}`} className="flex min-h-12 items-center rounded-xl border px-3 text-sm font-medium">
          जोड़ो / बदलो<span className="ml-1 text-xs font-normal text-muted-foreground">Edit list</span>
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2" role="tablist">
        {(["today", "yesterday"] as const).map((d) => (
          <button key={d} type="button" role="tab" aria-selected={day === d} onClick={() => setDay(d)}
            className={`min-h-12 rounded-xl border text-base font-medium ${day === d ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>
            {d === "today" ? "आज" : "कल"}
            <span className="ml-1 text-xs font-normal opacity-80">{d === "today" ? "Today" : "Yesterday"}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="py-3 text-center text-sm">अभी कोई मज़दूर नहीं है। &quot;जोड़ो&quot; दबाओ।<span className="block text-xs text-muted-foreground">No workers yet. Press Edit list to add.</span></p>
      ) : (
        <>
          <p className="text-base font-medium" aria-live="polite">
            {sum.present} हाज़िर · {sum.half} आधा · {sum.absent} गैरहाज़िर{sum.unmarked > 0 && ` · ${sum.unmarked} बाकी`}
            <span className="block text-xs font-normal text-muted-foreground">{sum.present} present, {sum.half} half, {sum.absent} absent{sum.unmarked > 0 && `, ${sum.unmarked} not marked`}</span>
          </p>
          {sum.unmarked > 0 && (
            <button type="button" onClick={allPresent} className="min-h-14 w-full rounded-xl border-2 border-emerald-600 text-base font-semibold text-emerald-700">
              सब हाज़िर लगाओ<span className="ml-1 text-xs font-normal">Mark all present</span>
            </button>
          )}
          <ul className="space-y-3">
            {list.map((w) => {
              const trade = TRADES.find((t) => t.value === w.trade);
              return (
                <li key={w.id} className="space-y-2 rounded-xl bg-muted/40 p-3">
                  <div className="text-base font-semibold">{w.name} <span className="text-xs font-normal text-muted-foreground">{trade?.hi ?? w.trade}{w.contractor ? ` · ${w.contractor}` : ""}</span></div>
                  <div className="grid grid-cols-3 gap-2">
                    {BUTTONS.map((b) => {
                      const on = current[w.id] === b.mark;
                      return (
                        <button key={b.mark} type="button" aria-pressed={on} onClick={() => setMark(w.id, on ? undefined : b.mark)}
                          className={`min-h-14 rounded-xl border px-1 text-base font-medium active:scale-95 ${on ? b.on : "bg-background"}`}>
                          {b.hi}<span className="block text-[10px] font-normal opacity-80">{b.en}</span>
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
