import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canViewSiteExpenseBudget, canViewSiteExpenseGodown } from "@/lib/permissions";
import { getSiteStock } from "@/lib/site-expense-godown-data";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SiteExpenseSubNav } from "../../../_components/sub-nav";
import { SiteTabs } from "../../_components/site-tabs";
import { money } from "../../../_components/format-money";

const big = (v: string) => <span className="text-2xl tabular-nums sm:text-3xl">{v}</span>;
const qty = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);

/** Handoff section 8, Stock sent tab: what the godown has sent to this site. */
export default async function SiteStockPage(props: PageProps<"/site-expense/sites/[siteId]/stock">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseGodown(user)) forbidden();

  const { siteId } = await props.params;
  const stock = await getSiteStock(siteId);
  if (!stock) notFound();

  return (
    <div className="space-y-6">
      <PageHeader title={stock.site.name} subtitle="Stock sent from the godown to this site." isFranchisee={false} />
      <SiteExpenseSubNav active="sites" />
      <Link href="/site-expense/sites" className="inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All sites
      </Link>
      <SiteTabs siteId={siteId} active="stock" showAll={canViewSiteExpenseBudget(user)} />

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Times sent" value={big(String(stock.times))} />
        <StatCard label="Value sent" value={big(money(stock.value))} caption="Also booked as entries in this site's ledger" />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold tracking-wide uppercase">By item</h2>
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stock.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">Nothing has been sent to this site yet.</TableCell>
                </TableRow>
              )}
              {stock.items.map((i) => (
                <TableRow key={i.itemId}>
                  <TableCell className="font-medium">{i.itemName}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(i.qty)} {i.unit}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(i.value)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      {stock.recent.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide uppercase">Latest stock outs</h2>
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead>Challan / receiver</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stock.recent.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{formatDate(r.date)}</TableCell>
                    <TableCell className="font-medium">{r.itemName}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(r.qty)} {r.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.rate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.value)}</TableCell>
                    <TableCell>{r.challanOrReceiver ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}
    </div>
  );
}
