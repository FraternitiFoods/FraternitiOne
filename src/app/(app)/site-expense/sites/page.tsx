import Link from "next/link";
import { db } from "@/lib/db";
import { getSiteContracts } from "@/lib/site-expense/data-contracts";
import { listEntries } from "@/lib/site-expense/data-ledger";
import { diffDays, formatDateKey, keyFromDbDate, todayKey } from "@/lib/site-expense/dates";
import { num } from "@/lib/site-expense/db-read";
import { Card, Empty, Kpi, KpiGrid, Pill, inr, td, tdNum, th } from "../_components/bits";
import { ApproveAll, LedgerTable, ManualRowForm } from "../_components/ledger-table";
import { Pager } from "../_components/pager";
import { SitePicker } from "../_components/site-picker";

export default async function SitesPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await props.searchParams;
  const siteId = typeof sp.site === "string" ? sp.site : null;
  const page = Number(typeof sp.page === "string" ? sp.page : 1) || 1;
  const sites = await db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const site = sites.find((s) => s.id === siteId) ?? null;
  const today = todayKey();

  if (!site) {
    const [per, last] = await Promise.all([
      db.siteExpEntry.groupBy({ by: ["siteId"], where: { deletedAt: null, isAdvance: false, siteId: { not: null } }, _sum: { amountPaid: true, amountReceived: true }, _count: true }),
      db.siteExpEntry.groupBy({ by: ["siteId"], where: { deletedAt: null, isAdvance: false, siteId: { not: null } }, _max: { date: true } }),
    ]);
    return (
      <div className="space-y-4">
        <SitePicker sites={sites} value={null} allowAll="— site chuno —" />
        <Card title="Sabhi sites" note="Site ka naam dabao to uska ledger khulega.">
          {sites.length === 0 ? <Empty>Abhi koi site nahi. &quot;New site &amp; category&quot; tab me site banao.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr><th className={th}>Site</th><th className={`${th} text-right`}>Paid</th><th className={`${th} text-right`}>Received</th><th className={`${th} text-right`}>Left</th><th className={`${th} text-right`}>Entries</th><th className={th}>Last entry</th></tr></thead>
              <tbody>{sites.map((s) => {
                const p = per.find((x) => x.siteId === s.id); const l = last.find((x) => x.siteId === s.id)?._max.date;
                const lk = l ? keyFromDbDate(l) : null; const paid = num(p?._sum.amountPaid), rec = num(p?._sum.amountReceived);
                return <tr key={s.id}><td className={td}><Link className="font-medium underline" href={`/site-expense/sites?site=${s.id}`}>{s.name}</Link></td><td className={tdNum}>{inr(paid)}</td><td className={tdNum}>{inr(rec)}</td><td className={tdNum}>{inr(paid - rec)}</td><td className={tdNum}>{p?._count ?? 0}</td><td className={td}>{lk ? formatDateKey(lk) : "—"} {lk && diffDays(lk, today) >= 7 && <Pill tone="warn">silent {diffDays(lk, today)} din</Pill>}</td></tr>;
              })}</tbody></table></div>
          )}
        </Card>
      </div>
    );
  }

  const [list, cats, contracts, pendingCount] = await Promise.all([
    listEntries({ siteId: site.id, status: "all", page }),
    db.siteExpCategory.findMany({ select: { name: true } }),
    getSiteContracts(site.id),
    db.siteExpEntry.count({ where: { siteId: site.id, deletedAt: null, isAdvance: false, approvals: { none: {} } } }),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SitePicker sites={sites} value={site.id} allowAll="Sabhi sites" />
        <ApproveAll siteId={site.id} pendingCount={pendingCount} />
      </div>
      <KpiGrid cols={3}>
        <Kpi label="Total paid" value={inr(list.paid)} />
        <Kpi label="Total received" value={inr(list.received)} />
        <Kpi label="Amount left to be reimbursed" value={inr(list.left)} tone={list.left > 0 ? "warn" : undefined} />
      </KpiGrid>
      <Card title={`${site.name} — ledger`} note="Naye se purane. Received, tracking, bill aur filed yahin se badlo (Enter dabao).">
        {list.rows.length === 0 ? <Empty>Is site me abhi koi entry nahi.</Empty> : <LedgerTable rows={list.rows} />}
      </Card>
      <Pager page={list.page} pageCount={list.pageCount} hrefFor={(p) => `/site-expense/sites?site=${site.id}&page=${p}`} />
      <ManualRowForm siteId={site.id} categoryNames={cats.map((c) => c.name)} today={today} />
      <Card title="Contractors" note="Naam pe click = signed letter" action={<Link href="/site-expense/contracts" className="text-sm underline">Contracts page</Link>}>
        {contracts.length === 0 ? <Empty>Koi contract nahi.</Empty> : (
          <table className="w-full text-sm"><thead><tr><th className={th}>Contractor</th><th className={`${th} text-right`}>Agreed</th><th className={`${th} text-right`}>Paid</th></tr></thead>
            <tbody>{contracts.map((c) => <tr key={c.id}><td className={td}>{c.hasLetter ? <a className="underline" href={`/api/site-expense/files/contract-letter/${c.id}`} target="_blank" rel="noreferrer">{c.label}</a> : c.letterLink ? <a className="underline" href={c.letterLink} target="_blank" rel="noreferrer">{c.label}</a> : c.label}</td><td className={tdNum}>{inr(c.price)}</td><td className={tdNum}>{inr(c.paid)}</td></tr>)}</tbody></table>
        )}
      </Card>
    </div>
  );
}
