"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDateKey } from "@/lib/site-expense/dates";
import type { ContractsPageData } from "@/lib/site-expense/data-contracts";
import { adjustContractorAdvance, addContract, addPurchase, removeContract } from "../actions";
import { Card, Empty, Field, Pill, controlClass, inr, td, tdNum, th } from "./bits";
import { UploadButton } from "./file-upload";
import { useRun } from "./use-run";

const STATUS: Record<string, [string, "good" | "warn" | "bad" | "mute"]> = {
  OVER_PAID: ["Over-paid", "bad"], FULLY_PAID: ["Fully paid", "good"], NOT_STARTED: ["Not started", "mute"], IN_PROGRESS: ["In progress", "warn"],
};
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function ContractsView({ data }: { data: ContractsPageData }) {
  const { run, pending } = useRun();
  const [c, setC] = useState({ siteId: data.sites[0]?.id ?? "", contractor: "", scope: "", price: "", letterLink: "" });
  const [p, setP] = useState({ siteId: data.sites[0]?.id ?? "", date: today(), item: "", categoryId: "", total: "", settled: "", paidBy: "OFFICE", contractId: "", covered: false, tokenType: "", proofLink: "", note: "" });
  const [a, setA] = useState({ masterContractId: data.masters[0]?.id ?? "", shareContractId: "", amount: "", categoryId: data.categories.find((x) => x.name === "Contractor")?.id ?? "", note: "" });

  const master = data.masters.find((m) => m.id === a.masterContractId);
  const shares = master ? data.siteContracts.filter((s) => s.contractor.trim().toLowerCase() === master.contractor.trim().toLowerCase()) : [];
  const sitePurchaseContracts = data.siteContracts.filter((s) => s.siteId === p.siteId);
  const cat = data.categories.find((x) => x.id === p.categoryId);

  return (
    <div className="space-y-4">
      <Card title="Contracts" note="Paid = site entries ka amount; Vendor/Contractor wali entries sirf utna jitna Token Paid hua. Payable = approved aur abhi diya nahi.">
        {data.contracts.length === 0 ? <Empty>Abhi koi contract nahi.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr><th className={th}>ID</th><th className={th}>Site</th><th className={th}>Contractor</th><th className={th}>Scope</th><th className={`${th} text-right`}>Agreed</th><th className={th}>Signed letter</th><th className={`${th} text-right`}>Paid</th><th className={`${th} text-right`}>Balance</th><th className={`${th} text-right`}>%</th><th className={th}>Status</th><th className={`${th} text-right`}>Payable</th><th className={`${th} text-right`}>Advance bacha</th><th className={th}></th></tr></thead>
            <tbody>{data.contracts.map((r) => (
              <tr key={r.id}>
                <td className={`${td} whitespace-nowrap`}>{r.code}<div className="text-xs text-muted-foreground">{formatDateKey(r.date)}</div></td>
                <td className={td}>{r.siteName}</td><td className={td}>{r.label}</td><td className={`${td} max-w-48 text-xs`}>{r.scope}</td>
                <td className={tdNum}>{inr(r.price)}</td>
                <td className={td}>
                  {r.hasLetter && <a className="underline" href={`/api/site-expense/files/contract-letter/${r.id}`} target="_blank" rel="noreferrer">{r.letterName ?? "letter"}</a>}
                  {r.letterLink && <a className="ml-1 underline" href={r.letterLink} target="_blank" rel="noreferrer">link</a>}
                  <div><UploadButton target={{ kind: "contract-letter", contractId: r.id }} label={r.hasLetter ? "Badlo" : "Letter upload"} size="xs" /></div>
                </td>
                <td className={tdNum}>{inr(r.paid)}</td><td className={tdNum}>{inr(r.balance)}</td><td className={tdNum}>{r.percent === null ? "" : `${(r.percent * 100).toFixed(0)}%`}</td>
                <td className={td}><Pill tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Pill></td>
                <td className={tdNum}>{inr(r.payable)}</td><td className={tdNum}>{r.advanceBalance === null ? "" : inr(r.advanceBalance)}</td>
                <td className={td}><Button size="xs" variant="ghost" onClick={() => window.confirm(`${r.code} hatana hai?`) && run(() => removeContract(r.id), { success: "Contract hata diya." })}>Hatao</Button></td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Naya contract" note="Site me 'Multiple' chuno to wo us contractor ka master (advance) contract banta hai.">
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => addContract({ ...c, siteId: c.siteId === "MULTIPLE" ? null : c.siteId }), { success: "Contract jud gaya. Letter upload karna ho to table me 'Letter upload' dabao." });
            if (r.ok) setC({ ...c, contractor: "", scope: "", price: "", letterLink: "" });
          }}>
            <Field label="Site"><select className={controlClass} value={c.siteId} onChange={(e) => setC({ ...c, siteId: e.target.value })}>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="MULTIPLE">Multiple (saari sites)</option></select></Field>
            <Field label="Contractor"><input required className={controlClass} value={c.contractor} onChange={(e) => setC({ ...c, contractor: e.target.value })} /></Field>
            <Field label="Scope of work" className="sm:col-span-2"><input className={controlClass} value={c.scope} onChange={(e) => setC({ ...c, scope: e.target.value })} /></Field>
            <Field label="Agreed price ₹"><input required type="number" min="1" step="0.01" className={controlClass} value={c.price} onChange={(e) => setC({ ...c, price: e.target.value })} /></Field>
            <Field label="Letter ka link (optional)"><input className={controlClass} value={c.letterLink} onChange={(e) => setC({ ...c, letterLink: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Button type="submit" disabled={pending}>Contract jodo</Button></div>
          </form>
        </Card>
        <Card title="Contractor advance" note="Multiple-site contractor ka advance kisi site me adjust karo. Us site me entry banti hai (approval pending) aur advance balance ghat jata hai.">
          {data.masters.length === 0 ? <Empty>Koi Multiple (master) contract nahi. Pehle upar &apos;Multiple&apos; site se contract banao.</Empty> : (
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
              e.preventDefault();
              const r = await run(() => adjustContractorAdvance(a), { success: "Advance adjust ho gaya, site me entry ban gayi." });
              if (r.ok) setA({ ...a, amount: "", note: "" });
            }}>
              <Field label="Contractor"><select className={controlClass} value={a.masterContractId} onChange={(e) => setA({ ...a, masterContractId: e.target.value, shareContractId: "" })}>{data.masters.map((m) => <option key={m.id} value={m.id}>{m.contractor} — bacha {inr(m.advanceBalance ?? 0)}</option>)}</select></Field>
              <Field label="Kis site me adjust"><select required className={controlClass} value={a.shareContractId} onChange={(e) => setA({ ...a, shareContractId: e.target.value })}><option value="">— chuno —</option>{shares.map((s) => <option key={s.id} value={s.id}>{s.siteName} ({s.code})</option>)}</select></Field>
              <Field label="Amount ₹"><input required type="number" min="0.01" step="0.01" className={controlClass} value={a.amount} onChange={(e) => setA({ ...a, amount: e.target.value })} /></Field>
              <Field label="Category"><select required className={controlClass} value={a.categoryId} onChange={(e) => setA({ ...a, categoryId: e.target.value })}><option value="">— chuno —</option>{data.categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
              <Field label="Note" className="sm:col-span-2"><input className={controlClass} value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} /></Field>
              <div className="sm:col-span-2">
                {master && shares.length === 0 && <p className="mb-2 text-xs text-amber-700">Is contractor ka kisi site me hissa (contract) nahi hai - pehle us site ka contract jodo.</p>}
                <Button type="submit" disabled={pending || !a.shareContractId}>Adjust karo</Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      <Card title="Office / contractor purchase" note="Covered = Yes: sirf register me, budget ya token me nahi. Covered = No: site me poora kharcha, token me sirf baaki payable.">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(() => addPurchase({
            siteId: p.siteId, date: p.date, item: p.item, categoryId: p.categoryId || null, categoryText: cat?.name ?? "", total: p.total, paidBy: p.paidBy,
            contractId: p.contractId || null, covered: p.covered, settled: p.settled === "" ? null : p.settled, tokenType: p.tokenType || null, proofLink: p.proofLink, note: p.note,
          }), { success: "Purchase jud gayi." });
          if (r.ok) setP({ ...p, item: "", total: "", settled: "", note: "", proofLink: "" });
        }}>
          <Field label="Site"><select className={controlClass} value={p.siteId} onChange={(e) => setP({ ...p, siteId: e.target.value, contractId: "" })}>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Date"><input type="date" required className={controlClass} value={p.date} onChange={(e) => setP({ ...p, date: e.target.value })} /></Field>
          <Field label="Item / kharcha"><input required className={controlClass} value={p.item} onChange={(e) => setP({ ...p, item: e.target.value })} /></Field>
          <Field label="Budget category"><select className={controlClass} value={p.categoryId} onChange={(e) => setP({ ...p, categoryId: e.target.value })}><option value="">— (item hi)</option>{data.categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Total ₹"><input required type="number" min="0.01" step="0.01" className={controlClass} value={p.total} onChange={(e) => setP({ ...p, total: e.target.value })} /></Field>
          <Field label="Pehle se settled ₹" hint="khaali = Office to poora, baaki 0"><input type="number" min="0" step="0.01" className={controlClass} value={p.settled} onChange={(e) => setP({ ...p, settled: e.target.value })} /></Field>
          <Field label="Kisne paid kiya"><select className={controlClass} value={p.paidBy} onChange={(e) => setP({ ...p, paidBy: e.target.value })}><option value="OFFICE">Office</option><option value="CONTRACTOR">Contractor</option><option value="OTHER">Other</option></select></Field>
          <Field label="Contract"><select className={controlClass} value={p.contractId} onChange={(e) => setP({ ...p, contractId: e.target.value })}><option value="">—</option>{sitePurchaseContracts.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.label}</option>)}</select></Field>
          <Field label="Contract price me shamil?"><select className={controlClass} value={p.covered ? "1" : "0"} onChange={(e) => setP({ ...p, covered: e.target.value === "1" })}><option value="0">No</option><option value="1">Yes (sirf register)</option></select></Field>
          <Field label="Token type (baaki ke liye)"><select className={controlClass} value={p.tokenType} onChange={(e) => setP({ ...p, tokenType: e.target.value })}><option value="">—</option><option>A</option><option>B</option><option>P</option></select></Field>
          <Field label="Proof link"><input className={controlClass} value={p.proofLink} onChange={(e) => setP({ ...p, proofLink: e.target.value })} /></Field>
          <Field label="Note"><input className={controlClass} value={p.note} onChange={(e) => setP({ ...p, note: e.target.value })} /></Field>
          <div className="sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={pending}>Purchase jodo</Button></div>
        </form>
      </Card>

      <Card title="Purchase register">
        {data.purchases.length === 0 ? <Empty>Abhi koi purchase nahi.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr><th className={th}>Ref</th><th className={th}>Date</th><th className={th}>Site</th><th className={th}>Item</th><th className={th}>Paid by</th><th className={`${th} text-right`}>Total</th><th className={`${th} text-right`}>Charge</th><th className={`${th} text-right`}>Settled</th><th className={`${th} text-right`}>Token paid</th><th className={`${th} text-right`}>Payable</th><th className={th}>Approval</th></tr></thead>
            <tbody>{data.purchases.map((r) => (
              <tr key={r.id}><td className={td}>{r.ref}</td><td className={`${td} whitespace-nowrap`}>{formatDateKey(r.date)}</td><td className={td}>{r.siteName}</td><td className={td}>{r.item}{r.contract && <div className="text-xs text-muted-foreground">{r.contract}</div>}</td><td className={td}>{r.paidBy.toLowerCase()}</td>
                <td className={tdNum}>{inr(r.total)}</td><td className={tdNum}>{inr(r.charge)}</td><td className={tdNum}>{inr(r.settled)}</td><td className={tdNum}>{inr(r.tokenPaid)}</td><td className={tdNum}>{inr(r.payable)}</td><td className={td}><Pill tone={r.covered ? "mute" : r.deleted ? "bad" : r.approval.startsWith("Approved") ? "good" : "warn"}>{r.approval}</Pill></td></tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}
