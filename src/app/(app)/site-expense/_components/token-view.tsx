"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TOKEN_NOTE, type TokenRow } from "@/lib/site-expense/token-calc";
import { addDaysKey, formatDateKey } from "@/lib/site-expense/dates";
import type { TokenPageData } from "@/lib/site-expense/data-token";
import { PAY_TYPES, type PayType } from "@/lib/site-expense/types";
import { markPcChecked, removeProof, saveGiven } from "../actions";
import { Card, Empty, Kpi, KpiGrid, Pill, controlClass, inr, td, tdNum, th } from "./bits";
import { UploadButton } from "./file-upload";
import { useRun } from "./use-run";

function GivenCell({ day, row, type }: { day: string; row: TokenRow; type: PayType }) {
  const { run, pending } = useRun();
  const asked = row.asked[type];
  const saved = row.given[type];
  const [v, setV] = useState(saved ? String(saved) : "");
  if (!asked) return <td className={td}></td>;
  const commit = () => (v === "" ? 0 : Number(v)) !== saved && run(() => saveGiven(day, row.key, type, v === "" ? 0 : v), { success: "Given save." }).then((r) => !r.ok && setV(saved ? String(saved) : ""));
  return (
    <td className={td}>
      <input type="number" min="0" step="0.01" aria-label={`Given ${type} ${row.siteName}`} className={`${controlClass} w-24 text-right`} value={v} disabled={pending} placeholder="0"
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && commit()} onBlur={commit} />
    </td>
  );
}

const STATUS = { PENDING: ["bad", "Pending"], PARTIAL: ["warn", "Partial"], PAID: ["good", "Paid"] } as const;

export function TokenView({ data }: { data: TokenPageData }) {
  const { run } = useRun();
  const { token, day } = data;
  const rows = token.sections.flatMap((s) => s.rows);
  const given = rows.filter((r) => r.givenTotal > 0);
  const proofMissing = given.filter((r) => !(data.proofs[r.key]?.length)).length;

  return (
    <div className="space-y-4 print:space-y-2">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted" href={`/site-expense/token?day=${addDaysKey(day, -1)}`}>← Pichla din</Link>
        <form method="get" className="flex items-center gap-2">
          <input type="date" name="day" defaultValue={day} className={controlClass} aria-label="Din chuno" />
          <button className="h-8 rounded-lg border border-border px-3 text-sm hover:bg-muted">Dekho</button>
        </form>
        <Link className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted" href={`/site-expense/token?day=${addDaysKey(day, 1)}`}>Agla din →</Link>
        <Link className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted" href="/site-expense/token">Aaj</Link>
        <Button variant="outline" onClick={() => window.print()}>Print</Button>
      </div>
      <h2 className="text-lg font-semibold">Token — {formatDateKey(day)}</h2>
      <p className="text-xs font-medium tracking-wide text-muted-foreground">{TOKEN_NOTE}</p>
      <KpiGrid>
        <Kpi label="Manga (asked)" value={inr(token.askedTotal)} />
        <Kpi label="Mila (given)" value={inr(token.givenTotal)} />
        <Kpi label="Baaki (balance)" value={inr(token.balance)} tone={token.balance > 0 ? "warn" : undefined} />
        <Kpi label="Proof baaki" value={proofMissing} tone={proofMissing ? "warn" : undefined} />
      </KpiGrid>
      {data.noType > 0 && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">{data.noType} entry me is din ki Token Date hai par Pay Type (A/B/P) nahi - wo token me nahi aayi. Entry desk se Pay Type lagao.</p>}

      {rows.length === 0 && <Card><Empty>Is din ke liye koi token entry nahi. Entry desk me Pay Type (A/B/P) aur Token date chuno.</Empty></Card>}

      {token.sections.map((s) => s.rows.length === 0 ? null : (
        <Card key={s.section} title={s.label}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>
                <th className={th}>Site / kharcha</th>
                {PAY_TYPES.map((t) => <th key={`a${t}`} className={`${th} text-right`}>{t}</th>)}
                {PAY_TYPES.map((t) => <th key={`g${t}`} className={th}>Given {t}</th>)}
                <th className={`${th} text-right`}>Balance</th><th className={th}>Status</th><th className={`${th} print:hidden`}>Proof</th>
              </tr></thead>
              <tbody>
                {s.rows.map((r) => {
                  const [tone, label] = STATUS[r.status];
                  const proofs = data.proofs[r.key] ?? [];
                  return (
                    <tr key={r.key}>
                      <td className={td}><b>{r.siteName}</b>{r.fillers.length > 0 && <div className="text-xs text-muted-foreground">{r.fillers.join(", ")}</div>}<div className="whitespace-pre-line text-xs text-muted-foreground">{r.lines.join("\n")}</div></td>
                      {PAY_TYPES.map((t) => <td key={t} className={tdNum}>{r.asked[t] ? inr(r.asked[t]) : ""}</td>)}
                      {PAY_TYPES.map((t) => <GivenCell key={`${r.key}${t}${r.given[t]}`} day={day} row={r} type={t} />)}
                      <td className={tdNum}>{inr(r.balance)}</td>
                      <td className={td}><Pill tone={tone}>{label}</Pill>{r.givenTotal > 0 && <div className="mt-1 text-xs">{proofs.length ? "proof ✓" : "proof baaki"}</div>}</td>
                      <td className={`${td} print:hidden`}>
                        {proofs.map((p) => <div key={p.id} className="flex items-center gap-1 text-xs"><a className="underline" href={`/api/site-expense/files/token-proof/${p.id}`} target="_blank" rel="noreferrer">{p.fileName}</a><button type="button" className="text-destructive" aria-label="Proof hatao" onClick={() => run(() => removeProof(p.id, "token"), { success: "Proof hata diya (log me hai)." })}>✕</button></div>)}
                        <UploadButton target={{ kind: "token-proof", day, rowKey: r.key }} label="Proof" size="xs" />
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-muted/50 font-semibold"><td className={td}>Total — {s.label}</td>{PAY_TYPES.map((t) => <td key={t} className={tdNum}>{inr(s.asked[t])}</td>)}{PAY_TYPES.map((t) => <td key={t} className={tdNum}>{inr(s.given[t])}</td>)}<td className={tdNum}>{inr(s.balance)}</td><td className={td} colSpan={2}></td></tr>
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      {rows.length > 0 && (
        <Card title="Grand total">
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {PAY_TYPES.map((t) => <div key={t}>{t}: <b>{inr(token.asked[t])}</b> <span className="text-muted-foreground">(diya {inr(token.given[t])})</span></div>)}
            <div className="font-semibold">GT: {inr(token.askedTotal)}</div>
          </div>
        </Card>
      )}

      <Card title="Token tracker" note="Done = koi pending, partial ya proof baaki nahi." >
        {data.tracker.length === 0 ? <Empty>Abhi koi token din nahi.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr><th className={th}>Date</th><th className={`${th} text-right`}>Manga</th><th className={`${th} text-right`}>Mila</th><th className={`${th} text-right`}>Baaki</th><th className={`${th} text-right`}>Pending</th><th className={`${th} text-right`}>Partial</th><th className={`${th} text-right`}>Paid</th><th className={`${th} text-right`}>Proof baaki</th><th className={th}>Done?</th><th className={th}>PC checked</th></tr></thead>
            <tbody>{data.tracker.map((t) => (
              <tr key={t.day}><td className={td}><Link className="underline" href={`/site-expense/token?day=${t.day}`}>{formatDateKey(t.day)}</Link></td><td className={tdNum}>{inr(t.asked)}</td><td className={tdNum}>{inr(t.given)}</td><td className={tdNum}>{inr(t.balance)}</td><td className={tdNum}>{t.pending}</td><td className={tdNum}>{t.partial}</td><td className={tdNum}>{t.paid}</td><td className={tdNum}>{t.proofMissing}</td>
                <td className={td}>{t.done ? <Pill tone="good">Done</Pill> : <Pill tone="warn">Baaki</Pill>}</td>
                <td className={td}><input type="checkbox" aria-label={`PC checked ${t.day}`} defaultChecked={t.pcChecked} onChange={(e) => run(() => markPcChecked(t.day, e.target.checked))} /></td></tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}
