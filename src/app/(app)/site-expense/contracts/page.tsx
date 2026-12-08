import Link from "next/link";
import { forbidden } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canEditSiteExpenseContracts, canViewSiteExpenseContracts } from "@/lib/permissions";
import { getVisibleSites } from "@/lib/site-expense-data";
import { getContracts } from "@/lib/site-expense-contract-data";
import { CONTRACT_STATUS_LABELS, type ContractStatus } from "@/lib/site-expense-contract-calc";
import { sumMoney, todayInIst, leftToReimburse } from "@/lib/site-expense-calc";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { money } from "../_components/format-money";
import { ContractsTable } from "./_components/contracts-table";
import { ContractDialog } from "./_components/contract-dialog";

const SELECT_CLASS =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const big = (v: string) => <span className="text-2xl tabular-nums sm:text-3xl">{v}</span>;

/** Handoff section 10: contractor deals, what was agreed, what has been paid (from entries tagged to each contract) and what is left. */
export default async function ContractsPage(props: PageProps<"/site-expense/contracts">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseContracts(user)) forbidden();
  const canEdit = canEditSiteExpenseContracts(user);

  const sp = await props.searchParams;
  const siteParam = typeof sp.site === "string" && sp.site ? sp.site : null;
  const statusParam = typeof sp.status === "string" && sp.status in CONTRACT_STATUS_LABELS ? (sp.status as ContractStatus) : null;

  const [sites, rows] = await Promise.all([getVisibleSites(user), getContracts({ siteId: siteParam, status: statusParam })]);
  const committed = sumMoney(rows.map((r) => r.agreedPrice));
  const paid = sumMoney(rows.map((r) => r.paid));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Expense"
        subtitle="Contractor deals and how much is paid."
        isFranchisee={false}
        action={
          canEdit ? (
            <ContractDialog
              sites={sites}
              today={todayInIst()}
              trigger={
                <Button>
                  <PlusIcon /> Add contract
                </Button>
              }
            />
          ) : undefined
        }
      />
      <SiteExpenseSubNav active="contracts" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Contracts" value={big(String(rows.length))} caption={siteParam || statusParam ? "with these filters" : undefined} />
        <StatCard label="Agreed (committed)" value={big(money(committed))} />
        <StatCard label="Paid to date" value={big(money(paid))} />
        <StatCard label="Balance to pay" value={big(money(leftToReimburse(committed, paid)))} className="ring-2 ring-foreground/25" />
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2">
        <select name="site" defaultValue={siteParam ?? ""} aria-label="Site" className={SELECT_CLASS}>
          <option value="">All sites</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={statusParam ?? ""} aria-label="Status" className={SELECT_CLASS}>
          <option value="">Any status</option>
          {Object.entries(CONTRACT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm">
          Apply
        </Button>
        <Button nativeButton={false} size="sm" variant="ghost" render={<Link href="/site-expense/contracts" />}>
          Clear
        </Button>
      </form>

      <ContractsTable rows={rows} showSite />
      <p className="text-xs text-muted-foreground">
        Paid to date is the sum of the entries tagged to the contract. Tag an entry to a contractor in the Entry Desk (open the entry, Accounts section).
      </p>
    </div>
  );
}
