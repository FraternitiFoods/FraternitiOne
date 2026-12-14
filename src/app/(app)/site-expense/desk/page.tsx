import Link from "next/link";
import { db } from "@/lib/db";
import { compareCategories } from "@/lib/site-expense/category-order";
import { listEntries, type EntryFilters } from "@/lib/site-expense/data-ledger";
import { toContractLite } from "@/lib/site-expense/db-read";
import { Card, Empty, Kpi, KpiGrid, controlClass, inr } from "../_components/bits";
import { EntryCard } from "../_components/entry-card";
import { Pager } from "../_components/pager";

const first = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function DeskPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await props.searchParams;
  const filters: EntryFilters = {
    status: (["pending", "approved", "all"] as const).find((s) => s === first(sp.status)) ?? "pending",
    siteId: first(sp.site) || undefined,
    categoryId: first(sp.category) || undefined,
    from: first(sp.from),
    to: first(sp.to),
    q: first(sp.q),
    noTax: first(sp.noTax) === "1",
    page: Number(first(sp.page) ?? 1) || 1,
  };
  const [list, sites, cats, contracts] = await Promise.all([
    listEntries(filters),
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.siteExpCategory.findMany({ orderBy: [{ groupName: "asc" }, { sortOrder: "asc" }], select: { id: true, name: true, groupName: true, sortOrder: true } }),
    db.siteExpContract.findMany({ where: { deletedAt: null } }),
  ]);
  cats.sort(compareCategories);
  const contractOpts = contracts.map(toContractLite).map((c) => ({ id: c.id, label: `${c.code} · ${c.label}`, siteId: c.siteId }));
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = { status: filters.status, site: filters.siteId, category: filters.categoryId, from: filters.from, to: filters.to, q: filters.q, noTax: filters.noTax ? "1" : undefined };
    for (const [k, v] of Object.entries({ ...cur, ...over })) if (v !== undefined && v !== "") p.set(k, String(v));
    return p.toString();
  };

  return (
    <div className="space-y-4">
      <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Approval
          <select name="status" defaultValue={filters.status} className={controlClass}>
            <option value="pending">Approval baaki</option><option value="approved">Approved</option><option value="all">Sab</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Site
          <select name="site" defaultValue={filters.siteId ?? ""} className={controlClass}><option value="">Sab sites</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Category
          <select name="category" defaultValue={filters.categoryId ?? ""} className={controlClass}><option value="">Sab</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Se<input type="date" name="from" defaultValue={filters.from} className={controlClass} /></label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Tak<input type="date" name="to" defaultValue={filters.to} className={controlClass} /></label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">Dhundo<input name="q" defaultValue={filters.q} placeholder="particulars / naam" className={controlClass} /></label>
        <label className="flex items-center gap-2 pb-1 text-xs"><input type="checkbox" name="noTax" value="1" defaultChecked={filters.noTax} /> Bina tax invoice</label>
        <button className="h-8 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground">Filter</button>
        <Link href="/site-expense/desk" className="pb-1.5 text-sm underline">Reset</Link>
      </form>

      <KpiGrid cols={3}>
        <Kpi label={`Total paid (${list.count} entries)`} value={inr(list.paid)} />
        <Kpi label="Received" value={inr(list.received)} />
        <Kpi label="Left to reimburse" value={inr(list.left)} />
      </KpiGrid>
      <p className="text-xs text-muted-foreground">Kisi ek ke tick se Approved. 1-2 tick peela, teeno hara. Sab tick hatao to approval hat jaata hai. Token ke liye approval zaroori nahi.</p>

      {list.rows.length === 0 ? <Card><Empty>Is filter me abhi koi entry nahi.</Empty></Card> : (
        <div className="space-y-3">
          {list.rows.map((e) => <EntryCard key={e.id} entry={e} categories={cats} contracts={contractOpts} />)}
        </div>
      )}
      <Pager page={list.page} pageCount={list.pageCount} hrefFor={(p) => `/site-expense/desk?${qs({ page: p })}`} />
    </div>
  );
}
