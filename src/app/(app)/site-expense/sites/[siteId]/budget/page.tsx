import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { cn } from "cn";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canAdminSiteExpense, canViewSiteExpenseBudget } from "@/lib/permissions";
import { APPROVED_BILLS_LIMIT, getSiteBudget } from "@/lib/site-expense-data";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime } from "@/lib/format";
import { SiteExpenseSubNav } from "../../../_components/sub-nav";
import { SiteTabs } from "../../_components/site-tabs";
import { money } from "../../../_components/format-money";
import { CategoryDialog } from "../../../settings/_components/category-dialog";
import { InfoForm } from "./_components/info-form";
import { ExpectedForm } from "./_components/expected-form";

function Variance({ value }: { value: number }) {
  return <span className={cn(value < 0 && "font-medium text-destructive", value === 0 && "text-muted-foreground")}>{money(value)}</span>;
}

/** Handoff section 8, Budget tab: project info, summary, Expected vs Actual (approved entries only), approved bills. */
export default async function SiteBudgetPage(props: PageProps<"/site-expense/sites/[siteId]/budget">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseBudget(user)) forbidden();
  const canEdit = canAdminSiteExpense(user);

  const { siteId } = await props.params;
  const budget = await getSiteBudget(siteId);
  if (!budget) notFound();
  const { summary } = budget;

  const tiles = [
    { label: "Total expense (approved only)", value: money(summary.totalExpense), strong: true },
    { label: "Expected", value: money(summary.expected) },
    { label: "Cost per sq ft", value: summary.costPerSqft === null ? "—" : money(summary.costPerSqft), hint: summary.costPerSqft === null ? "Set the area in Project info" : undefined },
    { label: "Contracts committed", value: money(summary.contractsCommitted) },
    { label: "Paid on contracts", value: money(summary.paidOnContracts) },
    { label: "Contract balance (to pay)", value: money(summary.contractBalance) },
    { label: "Uncommitted budget", value: money(summary.uncommitted) },
  ];

  const table = (
    <div className="space-y-4">
      {budget.groups.map((group) => (
        <div key={group.mainGroup} className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[34%]">{group.mainGroup}</TableHead>
                <TableHead className="text-right">Expenses till date (approved)</TableHead>
                <TableHead className="text-right">Expected</TableHead>
                <TableHead className="text-right">Variance</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {group.rows.map((row) => (
                <TableRow key={row.categoryId ?? "uncategorized"}>
                  <TableCell className="whitespace-normal">{row.name}</TableCell>
                  <TableCell className="text-right">{money(row.actual)}</TableCell>
                  <TableCell className="text-right">
                    {canEdit && row.categoryId ? (
                      <Input
                        name={`expected:${row.categoryId}`}
                        defaultValue={row.expected ? String(row.expected) : ""}
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={`Expected for ${row.name}`}
                        className="ml-auto h-8 w-32 text-right"
                      />
                    ) : (
                      money(row.expected)
                    )}
                  </TableCell>
                  <TableCell className="text-right"><Variance value={row.variance} /></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.note}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-foreground/5 font-medium hover:bg-foreground/5">
                <TableCell>Total</TableCell>
                <TableCell className="text-right">{money(group.actual)}</TableCell>
                <TableCell className="text-right">{money(group.expected)}</TableCell>
                <TableCell className="text-right"><Variance value={group.variance} /></TableCell>
                <TableCell className="text-xs font-normal text-muted-foreground">{group.count > 0 ? `${group.count} approved` : ""}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-4 font-medium ring-1 ring-foreground/10">
        <span>Grand total</span>
        <span className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>Approved: {money(budget.totals.actual)}</span>
          <span>Expected: {money(budget.totals.expected)}</span>
          <span>Variance: <Variance value={budget.totals.variance} /></span>
        </span>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={budget.site.name} subtitle="Site budget: Expected vs what has been approved." isFranchisee={false} />
      <SiteExpenseSubNav active="sites" />
      <Link href="/site-expense/sites" className="inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All sites
      </Link>
      <SiteTabs siteId={siteId} active="budget" showAll />

      <InfoForm siteId={siteId} info={budget.info} canEdit={canEdit} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="text-xs text-muted-foreground">{t.label}</div>
            <div className={cn("text-xl", t.strong && "font-semibold")}>{t.value}</div>
            {t.hint && <div className="text-[11px] text-muted-foreground">{t.hint}</div>}
          </div>
        ))}
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        Only approved entries count here (one approver tick is enough). Overview and the site ledger count every entry.
      </p>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Expected vs Actual</h2>
          {canEdit && <CategoryDialog groups={budget.categoryGroups} trigger={<Button size="sm" variant="outline">Add category / item</Button>} />}
        </div>
        {canEdit ? <ExpectedForm siteId={siteId}>{table}</ExpectedForm> : table}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold">Approved bills</h2>
          <p className="text-xs text-muted-foreground">
            {budget.billCount === 0
              ? "No approved entries yet."
              : budget.billCount > APPROVED_BILLS_LIMIT
                ? `Latest ${APPROVED_BILLS_LIMIT} of ${budget.billCount} approved entries.`
                : `${budget.billCount} approved ${budget.billCount === 1 ? "entry" : "entries"}.`}
          </p>
        </div>
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Date</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Particulars</TableHead>
                <TableHead>Vendor / bill</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Approved by</TableHead>
                <TableHead>Approved at</TableHead>
                <TableHead>Photo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {budget.bills.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    Approve an entry in the Entry Desk and it shows up here.
                  </TableCell>
                </TableRow>
              )}
              {budget.bills.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(b.expenseDate)}</TableCell>
                  <TableCell className="whitespace-normal">{b.category}</TableCell>
                  <TableCell className="whitespace-normal">{b.particulars}</TableCell>
                  <TableCell className="max-w-48 whitespace-normal text-xs text-muted-foreground">{b.vendorBillDetails ?? "—"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{money(b.amount)}</TableCell>
                  <TableCell className="whitespace-normal text-xs">{b.approvedBy.join(", ") || "—"}</TableCell>
                  <TableCell className="text-xs whitespace-nowrap">{b.approvedAt ? formatDateTime(b.approvedAt) : "—"}</TableCell>
                  <TableCell>
                    {b.firstBillFileId ? (
                      <a href={`/api/site-expense/files/${b.firstBillFileId}`} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-2">
                        View
                      </a>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
