import Link from "next/link";
import { forbidden } from "next/navigation";
import { AlertTriangleIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canEditSiteExpenseGodown, canViewSiteExpenseGodown } from "@/lib/permissions";
import { getVisibleSites } from "@/lib/site-expense-data";
import { getItemLevels, getSiteStock, getSiteWiseStock, getStockIns, getStockOuts, summarizeStock } from "@/lib/site-expense-godown-data";
import { todayInIst } from "@/lib/site-expense-calc";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { Pager } from "../_components/pager";
import { money } from "../_components/format-money";
import { deleteStockIn, deleteStockOut } from "./actions";
import { ConfirmDeleteButton } from "./_components/confirm-delete-button";
import { ItemDialog } from "./_components/item-dialog";
import { StockInDialog } from "./_components/stock-in-dialog";
import { StockOutDialog } from "./_components/stock-out-dialog";

const TABS = [
  { key: "items", label: "Stock items" },
  { key: "in", label: "Stock in" },
  { key: "out", label: "Stock out" },
  { key: "sites", label: "Site-wise stock" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const big = (v: string) => <span className="text-2xl tabular-nums sm:text-3xl">{v}</span>;
const qty = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);

/** Handoff section 11: the central godown. Stock comes in, goes out to sites (each stock out books an entry to that site's ledger). */
export default async function GodownPage(props: PageProps<"/site-expense/godown">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseGodown(user)) forbidden();
  const canEdit = canEditSiteExpenseGodown(user);

  const sp = await props.searchParams;
  const tab: TabKey = TABS.some((t) => t.key === sp.tab) ? (sp.tab as TabKey) : "items";
  const pageParam = Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? Math.min(pageParam, 10_000) : 1;
  const siteParam = typeof sp.site === "string" && sp.site ? sp.site : null;
  const today = todayInIst();

  const [levels, sites] = await Promise.all([getItemLevels(), getVisibleSites(user)]);
  const summary = summarizeStock(levels);
  const activeItems = levels.filter((l) => l.isActive);
  const itemStocks = activeItems.map((l) => ({ id: l.id, name: l.name, unit: l.unit, totalIn: l.totalIn, totalOut: l.totalOut, avgRate: l.avgRate }));

  return (
    <div className="space-y-6">
      <PageHeader title="Site Expense" subtitle="Central stock in, and stock sent to sites." isFranchisee={false} />
      <SiteExpenseSubNav active="godown" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Godown stock value" value={big(money(summary.totalValue))} caption="In stock × average rate" className="col-span-2 ring-2 ring-foreground/25 lg:col-span-2" />
        <StatCard label="Items" value={big(String(summary.itemCount))} />
        <StatCard
          label="Low stock"
          value={big(String(summary.low.length))}
          caption={summary.low.length === 0 ? "Everything is above its minimum" : "Below their minimum"}
          captionClassName={summary.low.length > 0 ? "text-destructive" : undefined}
        />
      </div>

      {summary.low.length > 0 && (
        <div className="rounded-xl bg-destructive/10 p-4 text-sm" role="alert">
          <div className="flex items-center gap-2 font-medium text-destructive">
            <AlertTriangleIcon className="size-4" /> Low stock
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
            {summary.low.map((l) => (
              <li key={l.id}>
                <b>{l.name}</b>: {qty(l.inGodown)} {l.unit} left <span className="text-muted-foreground">(minimum {qty(l.minStock)})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-1 border-b border-foreground/10 pb-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "items" ? "/site-expense/godown" : `/site-expense/godown?tab=${t.key}`}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm transition-colors",
              t.key === tab ? "bg-foreground text-background font-medium" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "items" && (
        <section className="space-y-3">
          {canEdit && (
            <div className="flex justify-end">
              <ItemDialog trigger={<Button size="sm"><PlusIcon /> Add item</Button>} />
            </div>
          )}
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Item</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead className="text-right">Total in</TableHead>
                  <TableHead className="text-right">Total out</TableHead>
                  <TableHead className="text-right">In godown now</TableHead>
                  <TableHead className="text-right">Average rate</TableHead>
                  <TableHead className="text-right">Stock value</TableHead>
                  <TableHead className="text-right">Minimum</TableHead>
                  <TableHead>Status</TableHead>
                  {canEdit && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {levels.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={canEdit ? 10 : 9} className="py-10 text-center text-sm text-muted-foreground">
                      No stock items yet.{canEdit ? " Add the first one." : ""}
                    </TableCell>
                  </TableRow>
                )}
                {levels.map((l) => (
                  <TableRow key={l.id} className={cn(!l.isActive && "opacity-60")}>
                    <TableCell className="font-medium whitespace-normal">
                      {l.name}
                      {!l.isActive && <span className="ml-2 text-xs font-normal text-muted-foreground">(inactive)</span>}
                    </TableCell>
                    <TableCell>{l.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.totalIn)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.totalOut)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{qty(l.inGodown)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(l.avgRate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(l.stockValue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.minStock ? qty(l.minStock) : "—"}</TableCell>
                    <TableCell>
                      <Badge variant={l.status === "LOW" ? "destructive" : "secondary"}>{l.status === "LOW" ? "Low stock" : "OK"}</Badge>
                    </TableCell>
                    {canEdit && (
                      <TableCell className="text-right">
                        <ItemDialog
                          item={{ id: l.id, name: l.name, unit: l.unit, minStock: l.minStock, isActive: l.isActive }}
                          trigger={<Button size="xs" variant="ghost">Edit</Button>}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {tab === "in" && <StockInTab page={page} canEdit={canEdit} items={activeItems} today={today} />}

      {tab === "out" && <StockOutTab page={page} canEdit={canEdit} itemStocks={itemStocks} sites={sites} today={today} />}

      {tab === "sites" && <SitesTab siteId={siteParam} />}
    </div>
  );
}

async function StockInTab({ page, canEdit, items, today }: { page: number; canEdit: boolean; items: { id: string; name: string; unit: string }[]; today: string }) {
  const { rows, pageCount } = await getStockIns(page);
  return (
    <section className="space-y-3">
      {canEdit && (
        <div className="flex justify-end">
          <StockInDialog items={items} today={today} trigger={<Button size="sm"><PlusIcon /> Add stock in</Button>} />
        </div>
      )}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Bill / PO</TableHead>
              <TableHead>Entered by</TableHead>
              <TableHead>Remark</TableHead>
              {canEdit && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={canEdit ? 10 : 9} className="py-10 text-center text-sm text-muted-foreground">No stock in yet.</TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">{formatDate(r.date)}</TableCell>
                <TableCell className="font-medium whitespace-normal">{r.itemName}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{qty(r.qty)} {r.unit}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.rate)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.amount)}</TableCell>
                <TableCell className="whitespace-normal">{r.vendor ?? "—"}</TableCell>
                <TableCell>{r.billNo ?? "—"}</TableCell>
                <TableCell className="text-xs">{r.enteredBy ?? "—"}</TableCell>
                <TableCell className="max-w-40 whitespace-normal text-xs text-muted-foreground">{r.remark ?? "—"}</TableCell>
                {canEdit && (
                  <TableCell className="text-right whitespace-nowrap">
                    <StockInDialog
                      items={items}
                      today={today}
                      stockIn={{ id: r.id, date: r.date, itemName: r.itemName, unit: r.unit, qty: r.qty, rate: r.rate, vendor: r.vendor, billNo: r.billNo, remark: r.remark }}
                      trigger={<Button size="xs" variant="ghost">Edit</Button>}
                    />
                    <ConfirmDeleteButton id={r.id} onDelete={deleteStockIn} question="Delete?" doneMessage="Stock in deleted" />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Pager page={page} pageCount={pageCount} basePath="/site-expense/godown" params={{ tab: "in" }} />
    </section>
  );
}

async function StockOutTab({
  page,
  canEdit,
  itemStocks,
  sites,
  today,
}: {
  page: number;
  canEdit: boolean;
  itemStocks: { id: string; name: string; unit: string; totalIn: number; totalOut: number; avgRate: number }[];
  sites: { id: string; name: string }[];
  today: string;
}) {
  const { rows, pageCount } = await getStockOuts(page);
  return (
    <section className="space-y-3">
      {canEdit && (
        <div className="flex justify-end">
          <StockOutDialog items={itemStocks} sites={sites} today={today} trigger={<Button size="sm"><PlusIcon /> Add stock out</Button>} />
        </div>
      )}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Site</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead>Sent by</TableHead>
              <TableHead>Challan / receiver</TableHead>
              <TableHead>Remark</TableHead>
              {canEdit && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={canEdit ? 10 : 9} className="py-10 text-center text-sm text-muted-foreground">No stock out yet.</TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">{formatDate(r.date)}</TableCell>
                <TableCell className="font-medium whitespace-normal">{r.itemName}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{qty(r.qty)} {r.unit}</TableCell>
                <TableCell>
                  <Link href={`/site-expense/sites/${r.siteId}`} className="underline-offset-2 hover:underline">{r.siteName}</Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{money(r.rate)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.value)}</TableCell>
                <TableCell className="text-xs">{r.sentBy ?? "—"}</TableCell>
                <TableCell className="whitespace-normal">{r.challanOrReceiver ?? "—"}</TableCell>
                <TableCell className="max-w-40 whitespace-normal text-xs text-muted-foreground">{r.remark ?? "—"}</TableCell>
                {canEdit && (
                  <TableCell className="text-right whitespace-nowrap">
                    <StockOutDialog
                      items={itemStocks}
                      sites={sites}
                      today={today}
                      stockOut={{ id: r.id, date: r.date, itemId: r.itemId, itemName: r.itemName, unit: r.unit, qty: r.qty, rate: r.rate, siteId: r.siteId, challanOrReceiver: r.challanOrReceiver, remark: r.remark }}
                      trigger={<Button size="xs" variant="ghost">Edit</Button>}
                    />
                    <ConfirmDeleteButton id={r.id} onDelete={deleteStockOut} question="Delete (also removes its entry)?" doneMessage="Stock out deleted" />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">Each stock out is also an entry in that site&apos;s ledger (Entry Desk). Edit or delete it here; the entry follows.</p>
      <Pager page={page} pageCount={pageCount} basePath="/site-expense/godown" params={{ tab: "out" }} />
    </section>
  );
}

async function SitesTab({ siteId }: { siteId: string | null }) {
  const [summary, detail] = await Promise.all([getSiteWiseStock(), siteId ? getSiteStock(siteId) : Promise.resolve(null)]);
  const total = summary.reduce((n, s) => n + Math.round(s.value * 100), 0) / 100;
  return (
    <section className="space-y-4">
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Site</TableHead>
              <TableHead className="text-right">Times sent</TableHead>
              <TableHead className="text-right">Value sent</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-sm text-muted-foreground">Nothing has been sent to a site yet.</TableCell>
              </TableRow>
            )}
            {summary.map((s) => (
              <TableRow key={s.siteId} className={cn(s.siteId === siteId && "bg-foreground/5")}>
                <TableCell className="font-medium">
                  <Link href={`/site-expense/godown?tab=sites&site=${s.siteId}`} className="underline-offset-2 hover:underline">{s.siteName}</Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{s.times}</TableCell>
                <TableCell className="text-right tabular-nums">{money(s.value)}</TableCell>
              </TableRow>
            ))}
            {summary.length > 0 && (
              <TableRow className="border-t-2 bg-foreground/5 font-semibold hover:bg-foreground/5">
                <TableCell>Total sent to sites</TableCell>
                <TableCell className="text-right tabular-nums">{summary.reduce((n, s) => n + s.times, 0)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(total)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {detail && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide uppercase">Sent to {detail.site.name}</h2>
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.items.map((i) => (
                  <TableRow key={i.itemId}>
                    <TableCell className="font-medium">{i.itemName}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(i.qty)} {i.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(i.value)}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="border-t-2 bg-foreground/5 font-semibold hover:bg-foreground/5">
                  <TableCell>Total ({detail.times} {detail.times === 1 ? "time" : "times"})</TableCell>
                  <TableCell />
                  <TableCell className="text-right tabular-nums">{money(detail.value)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </section>
  );
}
