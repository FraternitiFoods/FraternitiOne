"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { STOCK_UNITS } from "@/lib/site-expense/godown-calc";
import { formatDateKey } from "@/lib/site-expense/dates";
import type { GodownPageData } from "@/lib/site-expense/data-godown";
import { addStockIn, addStockItem, addStockOut, editStockIn, editStockOut, removeStockIn, removeStockOut } from "../actions";
import { Card, Empty, Field, Pill, controlClass, inr, td, tdNum, th } from "./bits";
import { useRun } from "./use-run";

type In = GodownPageData["ins"][number];
type Out = GodownPageData["outs"][number];
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function GodownView({ data }: { data: GodownPageData }) {
  const { run, pending } = useRun();
  const [item, setItem] = useState({ name: "", unit: "Nos", minStock: "0" });
  const [inF, setInF] = useState({ itemId: data.items[0]?.id ?? "", date: today(), qty: "", amount: "", vendor: "", note: "" });
  const [outF, setOutF] = useState({ itemId: data.items[0]?.id ?? "", date: today(), qty: "", siteId: data.sites[0]?.id ?? "", takenBy: "", remark: "" });
  const [editIn, setEditIn] = useState<In | null>(null);
  const [editOut, setEditOut] = useState<Out | null>(null);
  const itemOf = (id: string) => data.items.find((i) => i.id === id);

  return (
    <div className="space-y-4">
      {data.lowCount > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">{data.lowCount} item kam ya minus hai — neeche status dekho.</p>}
      <Card title="Stock items" note="Avg rate = IN amount ÷ IN qty. Godown me = IN − OUT.">
        {data.items.length === 0 ? <Empty>Abhi koi item nahi. Neeche naya item jodo.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr><th className={th}>Item</th><th className={`${th} text-right`}>IN</th><th className={`${th} text-right`}>OUT</th><th className={`${th} text-right`}>Godown me</th><th className={`${th} text-right`}>Avg rate</th><th className={`${th} text-right`}>Value</th><th className={`${th} text-right`}>Min</th><th className={th}>Status</th></tr></thead>
            <tbody>{data.items.map((i) => (
              <tr key={i.id}><td className={td}>{i.name} <span className="text-xs text-muted-foreground">{i.unit}</span></td><td className={tdNum}>{i.inQty}</td><td className={tdNum}>{i.outQty}</td><td className={tdNum}><b>{i.onHand}</b></td><td className={tdNum}>{inr(i.avgRate)}</td><td className={tdNum}>{inr(i.value)}</td><td className={tdNum}>{i.minStock}</td>
                <td className={td}><Pill tone={i.status === "OK" ? "good" : i.status === "LOW" ? "warn" : "bad"}>{i.statusText}</Pill></td></tr>
            ))}</tbody></table></div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Naya item">
          <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => addStockItem(item), { success: "Item jud gaya." }); if (r.ok) setItem({ name: "", unit: "Nos", minStock: "0" }); }}>
            <Field label="Naam"><input required className={controlClass} value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} /></Field>
            <Field label="Unit"><select className={controlClass} value={item.unit} onChange={(e) => setItem({ ...item, unit: e.target.value })}>{STOCK_UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field>
            <Field label="Min stock"><input type="number" min="0" step="0.01" className={controlClass} value={item.minStock} onChange={(e) => setItem({ ...item, minStock: e.target.value })} /></Field>
            <Button type="submit" disabled={pending}>Item jodo</Button>
          </form>
        </Card>
        <Card title="Stock IN (godown aaya)">
          <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => addStockIn(inF.itemId, inF), { success: "Stock IN save." }); if (r.ok) setInF({ ...inF, qty: "", amount: "", vendor: "", note: "" }); }}>
            <Field label="Item"><select required className={controlClass} value={inF.itemId} onChange={(e) => setInF({ ...inF, itemId: e.target.value })}>{data.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Date"><input type="date" required className={controlClass} value={inF.date} onChange={(e) => setInF({ ...inF, date: e.target.value })} /></Field>
              <Field label={`Qty${itemOf(inF.itemId) ? ` (${itemOf(inF.itemId)!.unit})` : ""}`}><input type="number" min="0.01" step="0.01" required className={controlClass} value={inF.qty} onChange={(e) => setInF({ ...inF, qty: e.target.value })} /></Field>
              <Field label="Total amount ₹"><input type="number" min="0" step="0.01" required className={controlClass} value={inF.amount} onChange={(e) => setInF({ ...inF, amount: e.target.value })} /></Field>
            </div>
            <Field label="Vendor (optional)"><input className={controlClass} value={inF.vendor} onChange={(e) => setInF({ ...inF, vendor: e.target.value })} /></Field>
            <Button type="submit" disabled={pending || !inF.itemId}>Stock IN save</Button>
          </form>
        </Card>
        <Card title="Stock OUT (site ko bheja)" note="Save karte hi us site me Godown entry banti hai: paid = received = value, approval pending.">
          <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => addStockOut(outF.itemId, outF), { success: "Stock OUT save, site me entry ban gayi." }); if (r.ok) setOutF({ ...outF, qty: "", takenBy: "", remark: "" }); }}>
            <Field label="Item"><select required className={controlClass} value={outF.itemId} onChange={(e) => setOutF({ ...outF, itemId: e.target.value })}>{data.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Date"><input type="date" required className={controlClass} value={outF.date} onChange={(e) => setOutF({ ...outF, date: e.target.value })} /></Field>
              <Field label="Qty"><input type="number" min="0.01" step="0.01" required className={controlClass} value={outF.qty} onChange={(e) => setOutF({ ...outF, qty: e.target.value })} /></Field>
            </div>
            <Field label="Site"><select required className={controlClass} value={outF.siteId} onChange={(e) => setOutF({ ...outF, siteId: e.target.value })}>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="Kisne liya"><input required className={controlClass} value={outF.takenBy} onChange={(e) => setOutF({ ...outF, takenBy: e.target.value })} /></Field>
            <Field label="Remark"><input className={controlClass} value={outF.remark} onChange={(e) => setOutF({ ...outF, remark: e.target.value })} /></Field>
            <Button type="submit" disabled={pending || !outF.itemId || !outF.siteId}>Stock OUT save</Button>
          </form>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Recent Stock IN">
          {data.ins.length === 0 ? <Empty>Abhi koi Stock IN nahi.</Empty> : (
            <table className="w-full text-sm"><thead><tr><th className={th}>Date</th><th className={th}>Item</th><th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Amount</th><th className={th}></th></tr></thead>
              <tbody>{data.ins.slice(0, 30).map((i) => editIn?.id === i.id ? (
                <tr key={i.id}><td className={td}><input type="date" className={controlClass} value={editIn.date} onChange={(e) => setEditIn({ ...editIn, date: e.target.value })} /></td><td className={td}>{i.item}</td>
                  <td className={td}><input type="number" step="0.01" className={`${controlClass} w-20`} value={editIn.qty} onChange={(e) => setEditIn({ ...editIn, qty: Number(e.target.value) })} /></td>
                  <td className={td}><input type="number" step="0.01" className={`${controlClass} w-24`} value={editIn.amount} onChange={(e) => setEditIn({ ...editIn, amount: Number(e.target.value) })} /></td>
                  <td className={td}><Button size="xs" onClick={async () => { const r = await run(() => editStockIn(i.id, editIn), { success: "Stock IN badal gaya, linked entries re-value." }); if (r.ok) setEditIn(null); }}>Save</Button> <Button size="xs" variant="ghost" onClick={() => setEditIn(null)}>X</Button></td></tr>
              ) : (
                <tr key={i.id}><td className={`${td} whitespace-nowrap`}>{formatDateKey(i.date)}</td><td className={td}>{i.item}</td><td className={tdNum}>{i.qty} {i.unit}</td><td className={tdNum}>{inr(i.amount)}</td>
                  <td className={`${td} whitespace-nowrap`}><Button size="xs" variant="ghost" onClick={() => setEditIn(i)}>Edit</Button><Button size="xs" variant="ghost" onClick={() => window.confirm("Ye Stock IN hatana hai? Avg rate badlega.") && run(() => removeStockIn(i.id), { success: "Stock IN hata diya." })}>Hatao</Button></td></tr>
              ))}</tbody></table>
          )}
        </Card>
        <Card title="Recent Stock OUT">
          {data.outs.length === 0 ? <Empty>Abhi koi Stock OUT nahi.</Empty> : (
            <table className="w-full text-sm"><thead><tr><th className={th}>Date</th><th className={th}>Item</th><th className={th}>Site</th><th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Value</th><th className={th}></th></tr></thead>
              <tbody>{data.outs.slice(0, 30).map((o) => editOut?.id === o.id ? (
                <tr key={o.id}><td className={td}><input type="date" className={controlClass} value={editOut.date} onChange={(e) => setEditOut({ ...editOut, date: e.target.value })} /></td><td className={td}>{o.item}</td>
                  <td className={td}><select className={controlClass} value={editOut.siteId} onChange={(e) => setEditOut({ ...editOut, siteId: e.target.value })}>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
                  <td className={td}><input type="number" step="0.01" className={`${controlClass} w-20`} value={editOut.qty} onChange={(e) => setEditOut({ ...editOut, qty: Number(e.target.value) })} /></td><td className={td}></td>
                  <td className={td}><Button size="xs" onClick={async () => { const r = await run(() => editStockOut(o.id, editOut), { success: "Stock OUT badla, site ki entry bhi badal gayi." }); if (r.ok) setEditOut(null); }}>Save</Button> <Button size="xs" variant="ghost" onClick={() => setEditOut(null)}>X</Button></td></tr>
              ) : (
                <tr key={o.id}><td className={`${td} whitespace-nowrap`}>{formatDateKey(o.date)}</td><td className={td}>{o.item}</td><td className={td}>{o.siteName}<div className="text-xs text-muted-foreground">{o.takenBy}</div></td><td className={tdNum}>{o.qty} {o.unit}</td><td className={tdNum}>{inr(o.value)}</td>
                  <td className={`${td} whitespace-nowrap`}><Button size="xs" variant="ghost" onClick={() => setEditOut(o)}>Edit</Button><Button size="xs" variant="ghost" onClick={() => window.confirm("Ye Stock OUT hatana hai? Site ki godown entry bhi hat jayegi.") && run(() => removeStockOut(o.id), { success: "Stock OUT aur site ki entry hat gayi." })}>Hatao</Button></td></tr>
              ))}</tbody></table>
          )}
        </Card>
      </div>
    </div>
  );
}
