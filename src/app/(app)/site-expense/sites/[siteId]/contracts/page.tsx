import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canEditSiteExpenseContracts, canViewSiteExpenseContracts, canViewSiteExpenseBudget } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getContracts } from "@/lib/site-expense-contract-data";
import { leftToReimburse, sumMoney, todayInIst } from "@/lib/site-expense-calc";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { SiteExpenseSubNav } from "../../../_components/sub-nav";
import { SiteTabs } from "../../_components/site-tabs";
import { money } from "../../../_components/format-money";
import { ContractsTable } from "../../../contracts/_components/contracts-table";
import { ContractDialog } from "../../../contracts/_components/contract-dialog";

const big = (v: string) => <span className="text-2xl tabular-nums sm:text-3xl">{v}</span>;

/** Handoff section 8, Contracts tab: this site's contracts with paid and balance. */
export default async function SiteContractsPage(props: PageProps<"/site-expense/sites/[siteId]/contracts">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseContracts(user)) forbidden();

  const { siteId } = await props.params;
  const site = await db.site.findUnique({ where: { id: siteId }, select: { id: true, name: true } });
  if (!site) notFound();

  const rows = await getContracts({ siteId });
  const committed = sumMoney(rows.map((r) => r.agreedPrice));
  const paid = sumMoney(rows.map((r) => r.paid));
  const canEdit = canEditSiteExpenseContracts(user);

  return (
    <div className="space-y-6">
      <PageHeader
        title={site.name}
        subtitle="Contracts for this site."
        isFranchisee={false}
        action={
          canEdit ? (
            <ContractDialog sites={[site]} today={todayInIst()} trigger={<Button><PlusIcon /> Add contract</Button>} />
          ) : undefined
        }
      />
      <SiteExpenseSubNav active="sites" />
      <Link href="/site-expense/sites" className="inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All sites
      </Link>
      <SiteTabs siteId={siteId} active="contracts" showAll={canViewSiteExpenseBudget(user)} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Contracts" value={big(String(rows.length))} />
        <StatCard label="Committed" value={big(money(committed))} />
        <StatCard label="Paid on contracts" value={big(money(paid))} />
        <StatCard label="Contract balance" value={big(money(leftToReimburse(committed, paid)))} className="ring-2 ring-foreground/25" />
      </div>
      <ContractsTable rows={rows} showSite={false} />
    </div>
  );
}
