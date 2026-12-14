"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDateKey } from "@/lib/site-expense/dates";
import { guessCategory } from "@/lib/site-expense/category-guess";
import type { EntryView } from "@/lib/site-expense/views";
import { addManualEntry, approveAllForSite, saveAccounting } from "../actions";
import { Card, Pill, controlClass, inr, td, tdNum, th } from "./bits";
import { useRun } from "./use-run";

function Row({ e }: { e: EntryView }) {
  const { run, pending } = useRun();
  const [rec, setRec] = useState(e.amountReceived === null ? "" : String(e.amountReceived));
  const [track, setTrack] = useState(e.trackingId ?? "");
  const [bill, setBill] = useState(e.billReceived);
  const [filed, setFiled] = useState(e.filedPrinted);
  const commitRec = () => (rec === "" ? null : Number(rec)) !== e.amountReceived && run(() => saveAccounting(e.id, { amountReceived: rec === "" ? null : rec }), { success: "Received save." });
  return (
    <tr className={pending ? "opacity-60" : ""}>
      <td className={`${td} whitespace-nowrap`}>{formatDateKey(e.date)}</td>
      <td className={td}><span title="Date, particulars aur amount lock hain">🔒 </span>{e.particulars}<div className="text-xs text-muted-foreground">{e.filledBy ?? ""}{e.purchaseRef ? ` · ${e.purchaseRef}` : ""}</div></td>
      <td className={`${td} text-xs text-muted-foreground`}>{e.categoryText}</td>
      <td className={tdNum}>{inr(e.amountPaid)}</td>
      <td className={td}>
        <input type="number" min="0" step="0.01" aria-label="Amount received" className={`${controlClass} w-28`} value={rec} placeholder="—"
          onChange={(ev) => setRec(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && commitRec()} onBlur={commitRec} />
      </td>
      <td className={td}><input aria-label="Tracking ID" className={`${controlClass} w-28`} value={track} onChange={(ev) => setTrack(ev.target.value)}
        onKeyDown={(ev) => ev.key === "Enter" && run(() => saveAccounting(e.id, { trackingId: track }))} onBlur={() => track !== (e.trackingId ?? "") && run(() => saveAccounting(e.id, { trackingId: track }))} /></td>
      <td className={td}><input type="checkbox" aria-label="Bill received" checked={bill} onChange={(ev) => { setBill(ev.target.checked); run(() => saveAccounting(e.id, { billReceived: ev.target.checked })).then((r) => !r.ok && setBill(!ev.target.checked)); }} /></td>
      <td className={td}><input type="checkbox" aria-label="Filed and printed" checked={filed} onChange={(ev) => { setFiled(ev.target.checked); run(() => saveAccounting(e.id, { filedPrinted: ev.target.checked })).then((r) => !r.ok && setFiled(!ev.target.checked)); }} /></td>
      <td className={td}>{e.ticks.length === 0 ? <Pill tone="warn">pending</Pill> : <Pill tone={e.ticks.length === 3 ? "good" : "warn"}>{e.ticks.length}/3</Pill>}</td>
    </tr>
  );
}

export function LedgerTable({ rows }: { rows: EntryView[] }) {
  return (
    <div className="max-h-[75vh] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-card"><tr>
          <th className={th}>Date</th><th className={th}>Particulars</th><th className={th}>Category</th><th className={`${th} text-right`}>Paid</th><th className={th}>Received</th><th className={th}>Tracking</th><th className={th}>Bill</th><th className={th}>Filed</th><th className={th}>Approval</th>
        </tr></thead>
        <tbody>{rows.map((e) => <Row key={e.id} e={e} />)}</tbody>
      </table>
    </div>
  );
}

/** Manual row (handoff 5.8): date, particulars, amount paid > 0, optional received; category is guessed live. */
export function ManualRowForm({ siteId, categoryNames, today }: { siteId: string; categoryNames: string[]; today: string }) {
  const { run, pending } = useRun();
  const [date, setDate] = useState(today);
  const [part, setPart] = useState("");
  const [paid, setPaid] = useState("");
  const [rec, setRec] = useState("");
  const guess = part.trim() ? guessCategory(part, categoryNames) : null;
  return (
    <Card title="Haath se row likho" note="Ye bhi approval pending se shuru hoti hai. Date, particulars aur amount baad me lock ho jaate hain.">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const r = await run(() => addManualEntry({ siteId, date, particulars: part, amountPaid: paid, amountReceived: rec === "" ? null : rec }), { success: "Row jud gayi." });
          if (r.ok) { setPart(""); setPaid(""); setRec(""); }
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Date<input type="date" max={today} required className={controlClass} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-muted-foreground">Particulars<input required className={controlClass} value={part} placeholder="porter kiraya" onChange={(e) => setPart(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Amount paid ₹<input required type="number" min="0.01" step="0.01" className={`${controlClass} w-32`} value={paid} onChange={(e) => setPaid(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Amount received ₹<input type="number" min="0" step="0.01" className={`${controlClass} w-32`} value={rec} onChange={(e) => setRec(e.target.value)} /></label>
        <Button type="submit" disabled={pending}>Row jodo</Button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">Category apne aap: {guess ? <b>{guess}</b> : "likhna shuru karo."}</p>
    </Card>
  );
}

export function ApproveAll({ siteId, pendingCount }: { siteId: string; pendingCount: number }) {
  const { run, pending } = useRun();
  const [slot, setSlot] = useState("YASH");
  if (pendingCount === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <select className={controlClass} value={slot} onChange={(e) => setSlot(e.target.value)} aria-label="Kiske naam se tick">
        <option value="YASH">Yash</option><option value="KARAN">Karan Sir</option><option value="ROHIT">Rohit Sir</option>
      </select>
      <Button type="button" variant="outline" disabled={pending} onClick={() => {
        if (window.confirm(`Is site ki ${pendingCount} pending entries sab approve kar deni hain?`)) run(() => approveAllForSite(siteId, slot), { success: "Sab pending approve ho gayi." });
      }}>Sab pending approve karo ({pendingCount})</Button>
    </div>
  );
}
