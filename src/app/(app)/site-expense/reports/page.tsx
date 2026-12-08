import Link from "next/link";
import { cn } from "cn";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { ensureSiteExpenseReady } from "@/lib/site-expense-data";
import { getReports, type Basis } from "@/lib/site-expense-overview-data";
import { leftToReimburse } from "@/lib/site-expense-calc";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { money } from "../_components/format-money";
import { CategoryTable } from "../_components/category-table";

const BASIS_TABS: { key: Basis; label: string; hint: string }[] = [
  { key: "approved", label: "Approved only", hint: "Budget view: an entry counts once one approver has ticked it." },
  { key: "all", label: "All entries", hint: "Same basis as the Overview: every entry, approved or not." },
];

const cell = (v: number) => (v === 0 ? <span className="text-muted-foreground/50">–</span> : money(v));

/** Handoff section 5: category x site grid, site totals, category totals. */
export default async function ReportsPage(props: PageProps<"/site-expense/reports">) {
  const user = await requireSiteExpenseUser();
  await ensureSiteExpenseReady();

  const sp = await props.searchParams;
  const basis: Basis = sp.basis === "all" ? "all" : "approved";
  const r = await getReports(user, basis);
  const active = BASIS_TABS.find((t) => t.key === basis)!;

  return (
    <div className="space-y-8">
      <PageHeader title="Site Expense" subtitle="Category by site grid, site totals and category totals." isFranchisee={false} />
      <SiteExpenseSubNav active="reports" />

      <div className="space-y-2">
        <div className="inline-flex rounded-lg bg-foreground/5 p-1" role="tablist" aria-label="What to count">
          {BASIS_TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === "approved" ? "/site-expense/reports" : `/site-expense/reports?basis=${t.key}`}
              role="tab"
              aria-selected={t.key === basis}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors",
                t.key === basis ? "bg-card font-medium shadow-sm ring-1 ring-foreground/10" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{active.hint}</p>
      </div>

      {r.totals.count === 0 ? (
        <div className="rounded-xl bg-card p-10 text-center ring-1 ring-foreground/10">
          <h2 className="text-sm font-semibold">Nothing to report yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            {basis === "approved" ? "Reports fill in as entries are approved. Switch to “All entries” to see everything." : "Reports fill in as expenses are entered."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total paid" value={<span className="text-2xl tabular-nums sm:text-3xl">{money(r.totals.paid)}</span>} caption={`${r.totals.count} ${r.totals.count === 1 ? "entry" : "entries"}`} />
            <StatCard label="Total received" value={<span className="text-2xl tabular-nums sm:text-3xl">{money(r.totals.received)}</span>} />
            <StatCard
              label="Left to reimburse"
              value={<span className="text-2xl tabular-nums sm:text-3xl">{money(leftToReimburse(r.totals.paid, r.totals.received))}</span>}
              className="col-span-2 lg:col-span-1"
            />
            <StatCard label="Sites" value={<span className="text-2xl tabular-nums sm:text-3xl">{r.siteTotals.length}</span>} caption="with entries" className="col-span-2 lg:col-span-1" />
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-wide uppercase">Site totals</h2>
            <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Site</TableHead>
                    <TableHead className="text-right">Entries</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead className="text-right">Left to reimburse</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.siteTotals.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">
                        <Link href={`/site-expense/sites/${s.id}`} className="underline-offset-2 hover:underline">
                          {s.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right">{s.count}</TableCell>
                      <TableCell className="text-right">{money(s.paid)}</TableCell>
                      <TableCell className="text-right">{money(s.received)}</TableCell>
                      <TableCell className="text-right font-medium">{money(s.left)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="border-t-2 bg-foreground/5 font-semibold hover:bg-foreground/5">
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right">{r.totals.count}</TableCell>
                    <TableCell className="text-right">{money(r.totals.paid)}</TableCell>
                    <TableCell className="text-right">{money(r.totals.received)}</TableCell>
                    <TableCell className="text-right">{money(leftToReimburse(r.totals.paid, r.totals.received))}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-wide uppercase">Category totals</h2>
            <CategoryTable report={r.categoryReport} />
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold tracking-wide uppercase">Category by site</h2>
              <p className="text-xs text-muted-foreground">Amount paid. Sites and categories with nothing are left out. Scroll sideways for more sites.</p>
            </div>
            <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
              <table className="w-max min-w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="sticky left-0 z-10 min-w-52 bg-card px-3 py-2 text-left font-medium">Category</th>
                    {r.grid.columns.map((c) => (
                      <th key={c.id} className="max-w-32 min-w-28 px-3 py-2 text-right font-medium">
                        <Link href={`/site-expense/sites/${c.id}`} className="block truncate underline-offset-2 hover:underline" title={c.name}>
                          {c.name}
                        </Link>
                      </th>
                    ))}
                    <th className="min-w-28 px-3 py-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {r.grid.groups.map((g) => [
                    <tr key={g.mainGroup} className="bg-muted font-medium">
                      <td className="sticky left-0 z-10 bg-muted px-3 py-1.5">{g.mainGroup}</td>
                      {g.byColumn.map((v, i) => (
                        <td key={i} className="px-3 py-1.5 text-right tabular-nums">{cell(v)}</td>
                      ))}
                      <td className="px-3 py-1.5 text-right tabular-nums">{money(g.total)}</td>
                    </tr>,
                    ...g.rows.map((row) => (
                      <tr key={`${g.mainGroup}/${row.categoryId ?? "none"}`} className="border-b border-foreground/5">
                        <td className="sticky left-0 z-10 bg-card py-1.5 pr-3 pl-6 text-muted-foreground">{row.name}</td>
                        {row.byColumn.map((v, i) => (
                          <td key={i} className="px-3 py-1.5 text-right tabular-nums">{cell(v)}</td>
                        ))}
                        <td className="px-3 py-1.5 text-right tabular-nums">{money(row.total)}</td>
                      </tr>
                    )),
                  ])}
                  <tr className="border-t-2 font-semibold">
                    <td className="sticky left-0 z-10 bg-card px-3 py-2">Total</td>
                    {r.grid.totals.byColumn.map((v, i) => (
                      <td key={i} className="px-3 py-2 text-right tabular-nums">{money(v)}</td>
                    ))}
                    <td className="px-3 py-2 text-right tabular-nums">{money(r.grid.totals.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
