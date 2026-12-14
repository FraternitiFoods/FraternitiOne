"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDateKey } from "@/lib/site-expense/dates";
import type { BudgetPageData } from "@/lib/site-expense/data-budget";
import { saveExpectedCells, saveSiteInfo } from "../actions";
import { Card, Empty, Kpi, KpiGrid, controlClass, inr, td, tdNum, th } from "./bits";
import { useRun } from "./use-run";

export function BudgetView({ data }: { data: BudgetPageData }) {
  const { run, pending } = useRun();
  const b = data.budget;
  const [info, setInfo] = useState({ ...data.info, areaSqft: data.info.areaSqft === null ? "" : String(data.info.areaSqft) });
  // Only changed cells are written: keep typed text per category, compare with what is saved.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const changed = Object.entries(typed).filter(([id, v]) => (v === "" ? null : Number(v)) !== (data.expected[id] ?? null));

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">Sirf APPROVED entries ginti hain. Expected aur site ki jaankari yahin bharo.</p>
      <KpiGrid>
        <Kpi label="Total expense (approved)" value={inr(b.tillDate)} />
        <Kpi label="Expected" value={inr(b.expected)} />
        <Kpi label="Cost / sq ft" value={b.costPerSqft === null ? "-" : inr(b.costPerSqft)} hint={b.costPerSqft === null ? "area bharo" : undefined} />
        <Kpi label="Variance (expected − actual)" value={inr(b.variance)} tone={b.variance < 0 ? "bad" : undefined} />
      </KpiGrid>
      <KpiGrid>
        <Kpi label="Contracts committed" value={inr(data.contractBlock.committed)} />
        <Kpi label="Paid on contracts" value={inr(data.contractBlock.paid)} />
        <Kpi label="Contract balance (to pay)" value={inr(data.contractBlock.balance)} />
        <Kpi label="Uncommitted budget" value={inr(data.contractBlock.uncommitted)} tone={data.contractBlock.uncommitted < 0 ? "bad" : undefined} hint="Expected − committed" />
      </KpiGrid>

      <Card title="Project info">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run(() => saveSiteInfo(data.site.id, { ...info, areaSqft: info.areaSqft === "" ? null : info.areaSqft }), { success: "Project info save." }); }}>
          {([["projectName", "Project name", "text"], ["startDate", "Start date", "date"], ["endDate", "End date", "date"], ["location", "Location", "text"], ["manager", "Project / site manager", "text"], ["areaSqft", "Area (sq ft)", "number"]] as const).map(([k, label, type]) => (
            <label key={k} className="flex flex-col gap-1 text-xs text-muted-foreground">{label}
              <input type={type} min={type === "number" ? 0 : undefined} step={type === "number" ? "0.01" : undefined} className={controlClass} value={info[k] ?? ""} onChange={(e) => setInfo({ ...info, [k]: e.target.value })} />
            </label>
          ))}
          <div className="flex items-end"><Button type="submit" disabled={pending}>Info save karo</Button></div>
        </form>
      </Card>

      <Card
        title="Breakup of total expenses"
        note="Till date = approved entries (Budget Category ke hisaab se). Expected khaali = budget nahi."
        action={<Button type="submit" disabled={pending || changed.length === 0} onClick={async () => {
          const r = await run(() => saveExpectedCells(data.site.id, changed.map(([categoryId, v]) => ({ categoryId, amount: v === "" ? null : v }))), { success: "Expected save ho gaya." });
          if (r.ok) setTyped({});
        }}>Expected save ({changed.length})</Button>}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className={th}>Details</th><th className={`${th} text-right`}>Expenses till date</th><th className={`${th} text-right`}>Expected</th><th className={`${th} text-right`}>Variance</th><th className={th}>Notes</th></tr></thead>
            <tbody>
              {b.groups.map((g) => (
                <GroupRows key={g.groupName} g={g} typed={typed} setTyped={setTyped} saved={data.expected} />
              ))}
              <tr className="bg-red-50 italic dark:bg-red-950/30"><td className={td}>Others (list me nahi wali categories)</td><td className={tdNum}>{inr(b.others.tillDate)}</td><td className={tdNum}>—</td><td className={tdNum}>—</td><td className={`${td} text-xs`}>{b.others.count ? `${b.others.names.join(", ")}` : ""}</td></tr>
              <tr className="bg-amber-50 font-semibold dark:bg-amber-950/30"><td className={td}>TOTAL</td><td className={tdNum}>{inr(b.tillDate)}</td><td className={tdNum}>{inr(b.expected)}</td><td className={tdNum}>{inr(b.variance)}</td><td className={td}></td></tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={`Approved bills — ${data.site.name}`}>
        {data.approvedBills.length === 0 ? <Empty>Abhi koi approved entry nahi.</Empty> : (
          <div className="max-h-[60vh] overflow-auto"><table className="w-full text-sm">
            <thead className="sticky top-0 bg-card"><tr><th className={th}>Date</th><th className={th}>Category</th><th className={th}>Particulars</th><th className={th}>Vendor / details</th><th className={`${th} text-right`}>Amount</th><th className={th}>Approved by</th><th className={th}>Approved at</th><th className={th}>Photo</th></tr></thead>
            <tbody>{data.approvedBills.map((r) => (
              <tr key={r.id}><td className={`${td} whitespace-nowrap`}>{formatDateKey(r.date)}</td><td className={td}>{r.category}</td><td className={td}>{r.particulars}</td><td className={`${td} text-xs text-muted-foreground`}>{r.vendor}</td><td className={tdNum}>{inr(r.amount)}</td><td className={td}>{r.approvedBy}</td><td className={`${td} whitespace-nowrap text-xs`}>{r.approvedAt ? new Date(r.approvedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : ""}</td><td className={td}>{r.photo ? <a className="underline" href={r.photo} target="_blank" rel="noreferrer">dekho</a> : "—"}</td></tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}

function GroupRows({ g, typed, setTyped, saved }: { g: BudgetPageData["budget"]["groups"][number]; typed: Record<string, string>; setTyped: (t: Record<string, string>) => void; saved: Record<string, number> }) {
  return (
    <>
      <tr className="bg-muted/60"><td className={`${td} font-semibold`} colSpan={5}>{g.groupName}</td></tr>
      {g.rows.map((r) => {
        const v = typed[r.categoryId] ?? (saved[r.categoryId] === undefined ? "" : String(saved[r.categoryId]));
        const exp = v === "" ? 0 : Number(v);
        return (
          <tr key={r.categoryId}>
            <td className={`${td} pl-5`}>{r.name}</td>
            <td className={tdNum}>{inr(r.tillDate)}</td>
            <td className={td}><input type="number" min="0" step="0.01" aria-label={`Expected ${r.name}`} className={`${controlClass} w-32 text-right`} value={v} onChange={(e) => setTyped({ ...typed, [r.categoryId]: e.target.value })} /></td>
            <td className={`${tdNum} ${exp - r.tillDate < 0 ? "text-destructive" : ""}`}>{inr(exp - r.tillDate)}</td>
            <td className={`${td} text-xs text-muted-foreground`}>{r.approvedCount ? `${r.approvedCount} entry approved` : ""}</td>
          </tr>
        );
      })}
      <tr className="font-medium"><td className={`${td} pl-5`}>Total — {g.groupName.replace(/^\d+\.\s*/, "")}</td><td className={tdNum}>{inr(g.tillDate)}</td><td className={tdNum}>{inr(g.expected)}</td><td className={tdNum}>{inr(g.variance)}</td><td className={td}></td></tr>
    </>
  );
}
