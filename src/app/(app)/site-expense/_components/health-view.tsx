"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDateKey } from "@/lib/site-expense/dates";
import type { HealthPageData } from "@/lib/site-expense/data-health";
import { dismissWarning, fixSiteRetry, retryForm } from "../actions";
import { Card, Empty, Pill, controlClass, inr, td, tdNum, th } from "./bits";
import { useRun } from "./use-run";

const FORM_LABEL: Record<string, string> = { SITE: "Site form", VENDOR: "Vendor / Contractor", OFFICE: "Office / Other", PETTY: "Petty cash" };
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

function ProblemRow({ p, sites }: { p: HealthPageData["problems"][number]; sites: HealthPageData["sites"] }) {
  const { run, pending } = useRun();
  const [site, setSite] = useState(sites[0]?.id ?? "");
  const siteIssue = /Site nahi mila/.test(p.error);
  return (
    <tr>
      <td className={`${td} whitespace-nowrap`}>{when(p.receivedAt)}</td>
      <td className={td}>{FORM_LABEL[p.form] ?? p.form}<div className="text-xs text-muted-foreground">{p.by}</div></td>
      <td className={td}><Pill tone="bad">{p.error}</Pill><div className="mt-1 text-xs text-muted-foreground">Site (form me): {p.site || "—"} · koshish {p.attempts}</div></td>
      <td className={td}>
        <div className="flex flex-wrap items-center gap-2">
          {siteIssue && (
            <>
              <select className={controlClass} value={site} onChange={(e) => setSite(e.target.value)} aria-label="Sahi site">{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <Button size="sm" disabled={pending || !site} onClick={() => run(() => fixSiteRetry(p.id, site), { success: "Site theek karke entry ban gayi." })}>Site theek karo, dobara try</Button>
            </>
          )}
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => retryForm(p.id), { success: "Entry ban gayi." })}>Dobara try</Button>
        </div>
      </td>
    </tr>
  );
}

export function HealthView({ data }: { data: HealthPageData }) {
  const { run } = useRun();
  return (
    <div className="space-y-4">
      <Card title="Routing errors" note="Jo form response entry nahi ban payi. Raw data surakshit hai - site theek karke dobara try karo.">
        {data.problems.length === 0 ? <Empty>Koi error nahi. 👍</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Kab</th><th className={th}>Form</th><th className={th}>Kya hua</th><th className={th}>Kya karein</th></tr></thead>
            <tbody>{data.problems.map((p) => <ProblemRow key={p.id} p={p} sites={data.sites} />)}</tbody></table></div>
        )}
      </Card>
      <Card title="Warnings" note="Entry ban gayi par kuch dekhna chahiye (jaise qty match nahi hui, contract link nahi hua).">
        {data.warnings.length === 0 ? <Empty>Koi warning nahi.</Empty> : (
          <table className="w-full text-sm"><thead><tr><th className={th}>Kab</th><th className={th}>Form</th><th className={th}>Warning</th><th className={th}></th></tr></thead>
            <tbody>{data.warnings.map((w) => (
              <tr key={w.id}><td className={`${td} whitespace-nowrap`}>{when(w.receivedAt)}</td><td className={td}>{FORM_LABEL[w.form] ?? w.form}<div className="text-xs text-muted-foreground">{w.by} · {w.site}</div></td><td className={td}><Pill tone="warn">{w.warning}</Pill></td>
                <td className={td}><Button size="sm" variant="ghost" onClick={() => run(() => dismissWarning(w.id), { success: "Theek hai." })}>Dekh liya</Button></td></tr>
            ))}</tbody></table>
        )}
      </Card>
      <Card title="Aakhri form responses">
        {data.recent.length === 0 ? <Empty>Abhi tak koi Google Form response nahi aayi.</Empty> : (
          <table className="w-full text-sm"><tbody>{data.recent.map((r) => <tr key={r.id}><td className={`${td} whitespace-nowrap`}>{when(r.receivedAt)}</td><td className={td}>{FORM_LABEL[r.form] ?? r.form}</td><td className={td}><Pill tone={r.status === "PROCESSED" ? "good" : r.status === "ERROR" ? "bad" : "warn"}>{r.status}</Pill></td></tr>)}</tbody></table>
        )}
      </Card>
      <Card title="Petty cash — Office" note="Office wale petty entries sirf yahan rehti hain; kisi site ya total me nahi judti.">
        {data.petty.length === 0 ? <Empty>Koi nahi.</Empty> : (
          <table className="w-full text-sm"><thead><tr><th className={th}>Date</th><th className={th}>Naam</th><th className={th}>Head</th><th className={th}>Kis liye</th><th className={`${th} text-right`}>Amount</th><th className={th}>Mode</th></tr></thead>
            <tbody>{data.petty.map((p) => <tr key={p.id}><td className={td}>{formatDateKey(p.date)}</td><td className={td}>{p.name}</td><td className={td}>{p.head}</td><td className={td}>{p.purpose}</td><td className={tdNum}>{inr(p.amount)}</td><td className={td}>{p.mode}</td></tr>)}</tbody></table>
        )}
      </Card>
    </div>
  );
}
