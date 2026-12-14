"use client";

import { useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { APPROVER_LABEL, APPROVER_SLOTS, TOKEN_SECTION_LABEL, type ApproverSlot, type PayType, type TokenSection } from "@/lib/site-expense/types";
import { formatDateKey } from "@/lib/site-expense/dates";
import type { CategoryOption, EntryView } from "@/lib/site-expense/views";
import { removeEntry, removeProof, saveAccounting, toggleTick } from "../actions";
import { Pill, controlClass, inr } from "./bits";
import { UploadButton } from "./file-upload";
import { useRun } from "./use-run";

export type ContractOption = { id: string; label: string; siteId: string | null };

const SOURCE_LABEL: Record<string, string> = {
  SITE_FORM: "Site form", VENDOR_FORM: "Vendor/Contractor form", OFFICE_FORM: "Office form", PETTY_FORM: "Petty cash form",
  MANUAL: "Haath se", GODOWN: "Godown", PURCHASE: "Purchase", ADVANCE_ADJUST: "Advance adjust",
};

/** One entry on the Entry desk: approval ticks (optimistic), accounts fields, proofs and delete. */
export function EntryCard({ entry, categories, contracts }: { entry: EntryView; categories: CategoryOption[]; contracts: ContractOption[] }) {
  const { run, pending } = useRun();
  const [ticks, setTicks] = useState<ApproverSlot[]>(entry.ticks.map((t) => t.slot));
  const [open, setOpen] = useState(false);
  const [received, setReceived] = useState(entry.amountReceived === null ? "" : String(entry.amountReceived));
  const [tokenPaid, setTokenPaid] = useState(entry.tokenPaid ? String(entry.tokenPaid) : "");
  const [tracking, setTracking] = useState(entry.trackingId ?? "");
  const tone = ticks.length === 0 ? "" : ticks.length >= 3 ? "border-l-emerald-500" : "border-l-amber-400";
  const amountTone = ticks.length === 0 ? "" : ticks.length >= 3 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300";
  const myContracts = contracts.filter((c) => (entry.isAdvance ? c.siteId === null : c.siteId === entry.siteId));

  async function tick(slot: ApproverSlot) {
    const next = !ticks.includes(slot);
    const before = ticks;
    setTicks(next ? [...ticks, slot] : ticks.filter((s) => s !== slot));
    const r = await run(() => toggleTick(entry.id, slot, next));
    if (!r.ok) setTicks(before);
  }
  const save = (patch: Record<string, unknown>, success?: string) => run(() => saveAccounting(entry.id, patch), { success });

  return (
    <article className={cn("rounded-xl border-l-4 bg-card p-4 ring-1 ring-foreground/10", tone || "border-l-transparent")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm"><b>{entry.siteName}</b> · {entry.particulars}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {formatDateKey(entry.date)} · {entry.filledBy ?? "-"} · {SOURCE_LABEL[entry.source] ?? entry.source}
            {entry.payer ? ` · payer: ${entry.payer}` : ""}{entry.mode ? ` · ${entry.mode}` : ""}
            {entry.purchaseRef ? ` · ${entry.purchaseRef}` : ""}{entry.contractLabel ? ` · contract: ${entry.contractLabel}` : ""}
            {entry.taxInvoice === false ? " · bina tax invoice" : ""}
          </div>
          {(entry.vendorText || entry.details) && <div className="mt-1 text-xs text-muted-foreground">{[entry.vendorText, entry.details].filter(Boolean).join(" | ")}</div>}
          <div className="mt-1 flex flex-wrap gap-2 text-xs">
            {entry.photoLinks.map((l, i) => <a key={l} href={l} target="_blank" rel="noreferrer" className="underline">Bill photo {i + 1}</a>)}
            {entry.photoLinks.length === 0 && <span className="text-muted-foreground">Bill photo nahi</span>}
          </div>
        </div>
        <div className={cn("rounded-lg px-2 text-xl font-semibold tabular-nums", amountTone)}>{inr(entry.amountPaid)}</div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {entry.isAdvance ? <Pill>Advance: site me adjust hone par judta hai</Pill> : APPROVER_SLOTS.map((s) => (
          <Button key={s} type="button" size="sm" variant={ticks.includes(s) ? "default" : "outline"} aria-pressed={ticks.includes(s)} onClick={() => tick(s)}>
            {ticks.includes(s) ? "✓ " : ""}{APPROVER_LABEL[s]}
          </Button>
        ))}
        {!entry.isAdvance && ticks.length > 0 && <Pill tone="good">Approved</Pill>}
        <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen((o) => !o)}>{open ? "Band karo" : "Edit / proof"}</Button>
      </div>

      {open && (
        <div className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {!entry.isAdvance && (
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">Budget category
                <select className={controlClass} value={entry.categoryId ?? ""} disabled={pending} onChange={(e) => e.target.value && save({ categoryId: e.target.value }, "Category badal di.")}>
                  {!entry.categoryId && <option value="">{entry.categoryText} (list me nahi)</option>}
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.groupName.replace(/^\d+\.\s*/, "")} › {c.name}</option>)}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">Pay type
              <select className={controlClass} value={entry.payType ?? ""} disabled={pending} onChange={(e) => save({ payType: (e.target.value || null) as PayType | null })}>
                <option value="">—</option><option>A</option><option>B</option><option>P</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">Token date
              <input type="date" className={controlClass} defaultValue={entry.tokenDate ?? ""} disabled={!entry.payType || pending} onChange={(e) => e.target.value && save({ tokenDate: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">Token section
              <select className={controlClass} value={entry.tokenSection ?? "SITE"} disabled={!entry.payType || pending} onChange={(e) => save({ tokenSection: e.target.value as TokenSection })}>
                {(Object.keys(TOKEN_SECTION_LABEL) as TokenSection[]).map((k) => <option key={k} value={k}>{TOKEN_SECTION_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">Token Paid (diya gaya)
              <input type="number" min="0" step="0.01" className={controlClass} value={tokenPaid} disabled={!entry.payType || pending} placeholder="0"
                onChange={(e) => setTokenPaid(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && save({ tokenPaid: tokenPaid === "" ? 0 : tokenPaid }, "Token Paid save.")}
                onBlur={() => Number(tokenPaid || 0) !== entry.tokenPaid && save({ tokenPaid: tokenPaid === "" ? 0 : tokenPaid }, "Token Paid save.")} />
            </label>
            {!entry.isAdvance && (
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">Amount received
                <input type="number" min="0" step="0.01" className={controlClass} value={received} disabled={pending} placeholder="khaali = baaki"
                  onChange={(e) => setReceived(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && save({ amountReceived: received === "" ? null : received }, "Received save.")}
                  onBlur={() => (received === "" ? null : Number(received)) !== entry.amountReceived && save({ amountReceived: received === "" ? null : received }, "Received save.")} />
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">Contract
              <select className={controlClass} value={entry.contractId ?? ""} disabled={pending} onChange={(e) => save({ contractId: e.target.value || null })}>
                <option value="">—</option>
                {myContracts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">Tracking ID
              <input className={controlClass} value={tracking} disabled={pending} onChange={(e) => setTracking(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save({ trackingId: tracking })} onBlur={() => tracking !== (entry.trackingId ?? "") && save({ trackingId: tracking })} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" defaultChecked={entry.billReceived} onChange={(e) => save({ billReceived: e.target.checked })} /> Bill received</label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" defaultChecked={entry.filedPrinted} onChange={(e) => save({ filedPrinted: e.target.checked })} /> Filed and printed</label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Payment proof:</span>
            {entry.proofs.map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 ring-1 ring-border">
                <a href={`/api/site-expense/files/entry-proof/${p.id}`} target="_blank" rel="noreferrer" className="underline">{p.fileName}</a>
                <button type="button" className="text-destructive" aria-label="Proof hatao" onClick={() => run(() => removeProof(p.id, "entry"), { success: "Proof hata diya (log me hai)." })}>✕</button>
              </span>
            ))}
            <UploadButton target={{ kind: "entry-proof", entryId: entry.id }} label="Proof upload" size="xs" />
          </div>
          <div className="flex justify-end">
            {entry.fromGodown ? <span className="text-xs text-muted-foreground">Godown entry: Godown page se Stock Out hatao.</span> : (
              <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => {
                if (window.confirm("Ye entry hatani hai? Total, approvals, token aur contract se turant nikal jayegi. Date / amount badalne ka tareeka: hatao aur dobara daalo.")) run(() => removeEntry(entry.id), { success: "Entry hata di." });
              }}>Entry hatao</Button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
