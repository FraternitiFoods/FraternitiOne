import Link from "next/link";
import { getDashboard } from "@/lib/site-expense/data-dashboard";
import { formatDateKey } from "@/lib/site-expense/dates";
import { Card, Kpi, KpiGrid, Pill, td, tdNum, th, inr, Empty } from "./_components/bits";
import { SitePicker } from "./_components/site-picker";

export default async function DashboardPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await props.searchParams;
  const siteParam = typeof sp.site === "string" ? sp.site : null;
  const d = await getDashboard(siteParam);
  const sel = d.selected;
  const maxBar = Math.max(1, ...d.series.map((b) => b.amount));
  const maxTop = Math.max(1, ...d.top10.map((s) => s.left));
  const maxCat = Math.max(1, ...(sel?.categories.groups.flatMap((g) => g.items.map((i) => i.paid)) ?? [1]));

  return (
    <div className="space-y-5">
      <KpiGrid>
        <Kpi label="Sites tracked" value={d.siteCount} />
        <Kpi label="Total paid (all sites)" value={inr(d.paid)} />
        <Kpi label="Total received" value={inr(d.received)} />
        <Kpi label="Outstanding to reimburse" value={inr(d.outstanding)} tone={d.outstanding > 0 ? "warn" : undefined} />
      </KpiGrid>
      <KpiGrid>
        <Kpi label="Form entries today" value={d.activity.todayCount} />
        <Kpi label="Via form today" value={inr(d.activity.todayAmount)} />
        <Kpi label="Via form, last 7 days" value={inr(d.activity.last7Amount)} hint="aaj milake" />
        <Kpi label="Routing errors" value={d.routingErrors} tone={d.routingErrors ? "bad" : undefined} hint={d.routingErrors ? <Link className="underline" href="/site-expense/health">Data health me dekho</Link> : "koi nahi"} />
      </KpiGrid>
      <div className="flex flex-wrap gap-2">
        <Pill>Entries 7 din: {d.activity.last7Count}</Pill>
        <Pill>Entries is mahine: {d.activity.monthCount}</Pill>
        <Pill>Via form is mahine: {inr(d.activity.monthAmount)}</Pill>
        <Pill tone={d.activity.noTaxInvoice ? "warn" : "mute"}>Bina tax invoice: {d.activity.noTaxInvoice}</Pill>
        <Pill tone={d.silent.length ? "warn" : "mute"}>Sites silent 7+ din: {d.silent.length}</Pill>
        <Pill tone={d.warnings ? "warn" : "mute"}>Warnings: {d.warnings}</Pill>
      </div>
      {d.silent.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Silent sites:{" "}
          {d.silent.map((s) => (
            <Link key={s.id} href={`/site-expense/sites?site=${s.id}`} className="mr-2 underline">{s.name} ({formatDateKey(s.lastEntryDate)})</Link>
          ))}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Selected site</h2>
        <SitePicker sites={d.sites} value={sel?.site.id ?? null} allowAll="— site chuno —" />
      </div>
      {sel ? (
        <KpiGrid>
          <Kpi label={`${sel.site.name}: paid`} value={inr(sel.paid)} />
          <Kpi label="Received" value={inr(sel.received)} />
          <Kpi label="Left to reimburse" value={inr(sel.left)} tone={sel.left > 0 ? "warn" : undefined} />
          <Kpi label="Entries / last entry" value={sel.entries} hint={sel.lastEntryDate ? formatDateKey(sel.lastEntryDate) : "abhi koi nahi"} />
        </KpiGrid>
      ) : (
        <p className="text-sm text-muted-foreground">Ek site chuno to uska hisaab neeche dikhega.</p>
      )}

      <Card title="Category-wise" note={sel ? `Sabhi sites · ${sel.site.name} ka paid aur % saath me` : "Sabhi sites (main category kholo)"}>
        {d.categories.groups.length === 0 ? <Empty>Abhi koi kharcha nahi.</Empty> : (
          <div className="space-y-1">
            {d.categories.groups.map((g) => {
              const sg = sel?.categories.groups.find((x) => x.groupName === g.groupName);
              return (
                <details key={g.groupName} className="rounded-lg border border-border px-3 py-2">
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{g.groupName}</span>
                    <span className="tabular-nums">{inr(g.paid)} <span className="text-xs text-muted-foreground">· baaki {inr(g.balance)} · {(g.share * 100).toFixed(1)}%{sel ? ` · site ${inr(sg?.paid ?? 0)} (${(((sg?.paid ?? 0) / Math.max(sel.categories.total, 1)) * 100).toFixed(1)}%)` : ""}</span></span>
                  </summary>
                  <table className="mt-2 w-full text-sm">
                    <thead><tr><th className={th}>Category</th><th className={`${th} text-right`}>Paid</th><th className={`${th} text-right`}>Received</th><th className={`${th} text-right`}>Balance</th><th className={`${th} text-right`}>Entries</th>{sel && <th className={`${th} text-right`}>{sel.site.name}</th>}</tr></thead>
                    <tbody>
                      {g.items.map((i) => (
                        <tr key={i.name}><td className={td}>{i.name}</td><td className={tdNum}>{inr(i.paid)}</td><td className={tdNum}>{inr(i.received)}</td><td className={tdNum}>{inr(i.balance)}</td><td className={tdNum}>{i.count}</td>{sel && <td className={tdNum}>{inr(sg?.items.find((x) => x.name === i.name)?.paid ?? 0)}</td>}</tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              );
            })}
            <div className="flex justify-between px-3 pt-2 text-sm font-semibold"><span>Total paid</span><span className="tabular-nums">{inr(d.categories.total)}</span></div>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Form se kharcha, 14 din" note="Sabse unchi bar = 100%">
          <div className="flex h-40 items-end gap-1" role="img" aria-label="Pichle 14 din ka form kharcha">
            {d.series.map((b, i) => (
              <div key={b.day} className="flex h-full flex-1 flex-col items-center justify-end text-[10px] text-muted-foreground" title={`${formatDateKey(b.day)}: ${inr(b.amount)}, ${b.count} entries`}>
                <div className={`w-full rounded-t ${i === d.series.length - 1 ? "bg-primary" : "bg-primary/50"}`} style={{ height: `${Math.max(b.amount / maxBar * 85, b.amount ? 3 : 0)}%` }} />
                <span className="mt-1">{b.day.slice(8)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Top 10 sites — reimburse baaki">
          {d.top10.filter((s) => s.left > 0).length === 0 ? <Empty>Kisi site ka reimburse baaki nahi.</Empty> : d.top10.filter((s) => s.left > 0).map((s) => (
            <Link key={s.id} href={`/site-expense/sites?site=${s.id}`} className="mt-2 block">
              <div className="flex justify-between text-sm"><span>{s.name}</span><b className="tabular-nums">{inr(s.left)}</b></div>
              <div className="h-1.5 rounded bg-muted"><div className="h-full rounded bg-primary/60" style={{ width: `${(s.left / maxTop) * 100}%` }} /></div>
            </Link>
          ))}
        </Card>
        <Card title={sel ? `${sel.site.name} — category-wise paid` : "Selected site — category-wise paid"}>
          {sel && sel.categories.groups.length ? sel.categories.groups.flatMap((g) => g.items).sort((a, b) => b.paid - a.paid).slice(0, 12).map((i) => (
            <div key={i.name} className="mt-2"><div className="flex justify-between text-sm"><span>{i.name}</span><b className="tabular-nums">{inr(i.paid)}</b></div><div className="h-1.5 rounded bg-muted"><div className="h-full rounded bg-primary/60" style={{ width: `${(i.paid / maxCat) * 100}%` }} /></div></div>
          )) : <Empty>{sel ? "Is site me abhi koi kharcha nahi." : "Pehle site chuno."}</Empty>}
        </Card>
        <Card title="Payer aur mode (sabhi sites)">
          {d.payers.length === 0 ? <Empty>Abhi koi entry nahi.</Empty> : (
            <div className="grid gap-4 sm:grid-cols-2">
              <table className="w-full text-sm"><thead><tr><th className={th}>Payer</th><th className={`${th} text-right`}>₹</th></tr></thead><tbody>{d.payers.map((p) => <tr key={p.name}><td className={td}>{p.name}</td><td className={tdNum}>{inr(p.amount)}</td></tr>)}</tbody></table>
              <table className="w-full text-sm"><thead><tr><th className={th}>Mode</th><th className={`${th} text-right`}>₹</th></tr></thead><tbody>{d.modes.map((p) => <tr key={p.name}><td className={td}>{p.name}</td><td className={tdNum}>{inr(p.amount)}</td></tr>)}</tbody></table>
            </div>
          )}
        </Card>
      </div>

      <Card title="Latest 15 entries">
        <EntryMini rows={d.latest} showSite />
      </Card>
      {sel && (
        <Card title={`${sel.site.name} — latest 10`} action={<Link className="text-sm underline" href={`/site-expense/sites?site=${sel.site.id}`}>Poora ledger</Link>}>
          <EntryMini rows={sel.latest} />
        </Card>
      )}
    </div>
  );
}

function EntryMini({ rows, showSite }: { rows: Awaited<ReturnType<typeof getDashboard>>["latest"]; showSite?: boolean }) {
  if (rows.length === 0) return <Empty>Abhi koi entry nahi.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr><th className={th}>Date</th>{showSite && <th className={th}>Site</th>}<th className={th}>Particulars</th><th className={th}>By</th><th className={`${th} text-right`}>Paid</th><th className={th}>Approval</th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              <td className={`${td} whitespace-nowrap`}>{formatDateKey(e.date)}</td>
              {showSite && <td className={td}>{e.siteName}</td>}
              <td className={td}>{e.particulars}</td>
              <td className={td}>{e.filledBy ?? "-"}</td>
              <td className={tdNum}>{inr(e.amountPaid)}</td>
              <td className={td}>{e.isAdvance ? <Pill>advance</Pill> : e.ticks.length === 0 ? <Pill tone="warn">pending</Pill> : <Pill tone={e.ticks.length === 3 ? "good" : "warn"}>{e.ticks.length}/3</Pill>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
