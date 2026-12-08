import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { cn } from "cn";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canSubmitSiteExpense } from "@/lib/permissions";
import { ensureSiteExpenseReady } from "@/lib/site-expense-data";
import { getOverview } from "@/lib/site-expense-overview-data";
import { SILENT_AFTER_DAYS } from "@/lib/site-expense-report-calc";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { SiteExpenseSubNav } from "./_components/sub-nav";
import { money } from "./_components/format-money";
import { SiteFilter } from "./_components/site-filter";
import { DailyChart } from "./_components/daily-chart";
import { ShareBars } from "./_components/share-bars";
import { CategoryTable } from "./_components/category-table";
import { LatestEntries } from "./_components/latest-entries";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold tracking-wide uppercase">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

const big = (value: string) => <span className="text-2xl tabular-nums sm:text-3xl">{value}</span>;
const entries = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;

/** Handoff section 9: the company-wide money picture, with a site filter for the site blocks. Counts ALL entries (approved or not). */
export default async function OverviewPage(props: PageProps<"/site-expense">) {
  const user = await requireSiteExpenseUser();
  await ensureSiteExpenseReady();

  const sp = await props.searchParams;
  const o = await getOverview(user, typeof sp.site === "string" ? sp.site : null);
  const site = o.selectedSite;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Site Expense"
        subtitle="Company-wide money picture: paid, received and left to reimburse."
        isFranchisee={false}
        action={
          canSubmitSiteExpense(user) ? (
            <Button nativeButton={false} render={<Link href="/site-expense/new" />}>
              <PlusIcon /> New expense
            </Button>
          ) : undefined
        }
      />
      <SiteExpenseSubNav active="overview" />

      {o.totals.count === 0 ? (
        <div className="rounded-xl bg-card p-10 text-center ring-1 ring-foreground/10">
          <h2 className="text-sm font-semibold">Nothing to show yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Totals and charts appear here once expenses are entered.</p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <SiteFilter sites={o.sites} selectedId={site?.id ?? null} />
            <p className="text-xs text-muted-foreground">
              Everything is company-wide except the blocks marked “Site”. This page counts every entry, approved or not.
            </p>
          </div>

          {/* The three numbers that matter most. */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total paid" value={big(money(o.totals.paid))} caption={entries(o.totals.count)} />
            <StatCard label="Total received" value={big(money(o.totals.received))} caption="Given back to people" />
            <StatCard
              label="Left to reimburse"
              value={big(money(o.totals.left))}
              caption="Paid minus received"
              className="col-span-2 ring-2 ring-foreground/25 lg:col-span-1"
            />
            <StatCard label="Sites tracked" value={big(String(o.sitesTracked))} caption={`with entries, of ${o.activeSites} active sites`} className="col-span-2 lg:col-span-1" />
          </div>

          <Section title="Activity" hint="By the day the entry was made.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard label="Today" value={money(o.today.paid)} caption={entries(o.today.count)} />
              <StatCard label="Last 7 days" value={money(o.last7.paid)} caption={entries(o.last7.count)} />
              <StatCard label="This month" value={money(o.month.paid)} caption={entries(o.month.count)} />
            </div>
            <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <div className="mb-3 text-sm font-medium">Last 14 days</div>
              <DailyChart points={o.daily} />
            </div>
          </Section>

          <Section title="Needs attention">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard
                label="No tax invoice"
                value={o.noTaxInvoice}
                caption={`of ${entries(o.totals.count)}`}
                captionClassName={o.noTaxInvoice > 0 ? "text-amber-700 dark:text-amber-400" : undefined}
              />
              <StatCard
                label="Warnings"
                value={o.missingPhoto}
                caption={o.missingPhoto === 0 ? "Every entry has a bill photo" : "Entries missing a bill photo"}
                captionClassName={o.missingPhoto > 0 ? "text-destructive" : undefined}
              />
              <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Sites silent {SILENT_AFTER_DAYS}+ days</div>
                <div className="mt-1 text-2xl font-semibold">{o.silent.length}</div>
                {o.silent.length === 0 ? (
                  <div className="mt-1 text-xs text-muted-foreground">Every site with entries is active</div>
                ) : (
                  <details className="group mt-1">
                    <summary className="cursor-pointer text-xs text-muted-foreground underline-offset-2 select-none hover:text-foreground hover:underline">
                      Show the list
                    </summary>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm">
                      {o.silent.map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-2">
                          <Link href={`/site-expense/sites/${s.id}`} className="truncate underline-offset-2 hover:underline">
                            {s.name}
                          </Link>
                          <span className="shrink-0 text-xs text-muted-foreground">{s.days} days</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          </Section>

          {site && o.siteSummary && (
            <Section title={`Site: ${site.name}`} hint="Only this site. Open its ledger for every entry.">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Paid" value={big(money(o.siteSummary.paid))} />
                <StatCard label="Received" value={big(money(o.siteSummary.received))} />
                <StatCard label="Left to reimburse" value={big(money(o.siteSummary.left))} />
                <StatCard label="Entries" value={big(String(o.siteSummary.count))} caption={<Link href={`/site-expense/sites/${site.id}`} className="underline underline-offset-2">Open ledger</Link>} />
              </div>
            </Section>
          )}

          <div className="grid gap-8 lg:grid-cols-2">
            <Section title="Top sites to reimburse" hint="Sites where the most money is still owed.">
              {o.topSites.length === 0 ? (
                <p className="rounded-xl bg-card p-8 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">Nobody is owed money.</p>
              ) : (
                <ol className="divide-y divide-foreground/10 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
                  {o.topSites.map((s, i) => (
                    <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                      <span className="mt-0.5 w-5 shrink-0 text-sm text-muted-foreground tabular-nums">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/site-expense/sites/${s.id}`} className="block truncate text-sm font-medium underline-offset-2 hover:underline">
                          {s.name}
                        </Link>
                        <div className="text-[11px] text-muted-foreground">
                          Paid {money(s.paid)} · Received {money(s.received)} · {entries(s.count)}
                          {s.lastEntryAt && <> · last {formatDate(s.lastEntryAt)}</>}
                        </div>
                      </div>
                      <div className={cn("shrink-0 text-right text-sm font-semibold tabular-nums")}>{money(s.left)}</div>
                    </li>
                  ))}
                </ol>
              )}
            </Section>

            <div className="space-y-8">
              <Section title="Paid by who paid">
                <div className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <div>
                    {site && <div className="mb-2 text-xs font-medium text-muted-foreground">All sites</div>}
                    <ShareBars rows={o.payers} />
                  </div>
                  {site && o.payersSite && (
                    <div className="border-t border-foreground/10 pt-4">
                      <div className="mb-2 text-xs font-medium text-muted-foreground">Site: {site.name}</div>
                      <ShareBars rows={o.payersSite} emptyText="No entries for this site." />
                    </div>
                  )}
                </div>
              </Section>
              <Section title="Paid by mode of payment">
                <div className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <div>
                    {site && <div className="mb-2 text-xs font-medium text-muted-foreground">All sites</div>}
                    <ShareBars rows={o.modes} />
                  </div>
                  {site && o.modesSite && (
                    <div className="border-t border-foreground/10 pt-4">
                      <div className="mb-2 text-xs font-medium text-muted-foreground">Site: {site.name}</div>
                      <ShareBars rows={o.modesSite} emptyText="No entries for this site." />
                    </div>
                  )}
                </div>
              </Section>
            </div>
          </div>

          <Section title="By category" hint="Tap a group to see its items.">
            <CategoryTable report={o.categoryReport} siteName={site?.name ?? null} />
          </Section>

          <div className="grid gap-8 lg:grid-cols-2">
            <Section title="Latest 15 entries" hint="All sites.">
              <LatestEntries entries={o.latestAll} slotCount={o.slotCount} showSite />
            </Section>
            {site && o.latestSite && (
              <Section title={`Latest 10 for ${site.name}`}>
                <LatestEntries entries={o.latestSite} slotCount={o.slotCount} showSite={false} emptyText="No entries for this site yet." />
              </Section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
