import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import {
  canAdminSiteExpense,
  canApproveSiteExpense,
  canManageSiteExpenseAccounts,
  canViewSiteExpenseBudget,
  siteExpenseScope,
} from "@/lib/permissions";
import { getExpenseLists, getSiteLedger } from "@/lib/site-expense-data";
import { getContractChoicesBySite } from "@/lib/site-expense-contract-data";
import { PageHeader } from "@/components/page-header";
import { SiteTabs } from "../_components/site-tabs";
import { SiteExpenseSubNav } from "../../_components/sub-nav";
import { ExpenseTable } from "../../_components/expense-table";
import { TotalsStrip } from "../../_components/totals-strip";
import { Pager } from "../../_components/pager";

/** Handoff section 8, Ledger tab: three totals on top, then this site's expenses. (Budget, Contracts and Stock tabs come in later phases.) */
export default async function SiteLedgerPage(props: PageProps<"/site-expense/sites/[siteId]">) {
  const user = await requireSiteExpenseUser();
  if (siteExpenseScope(user) === "NONE") forbidden();

  const { siteId } = await props.params;
  const sp = await props.searchParams;
  const pageParam = Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? Math.min(pageParam, 10_000) : 1;

  const [ledger, lists] = await Promise.all([getSiteLedger(user, siteId, page), getExpenseLists()]);
  if (!ledger) notFound();

  const contractsBySite = await getContractChoicesBySite([siteId]);
  const mySlotIds = canApproveSiteExpense(user) ? ledger.slots.filter((s) => s.userId === user.id).map((s) => s.id) : [];

  return (
    <div className="space-y-6">
      <PageHeader title={ledger.site.name} subtitle="Site ledger: every expense for this site." isFranchisee={false} />
      <SiteExpenseSubNav active="sites" />
      <Link href="/site-expense/sites" className="inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All sites
      </Link>

      <SiteTabs siteId={siteId} active="ledger" showAll={canViewSiteExpenseBudget(user)} />

      <TotalsStrip totals={ledger.totals} />
      <ExpenseTable
        rows={ledger.rows}
        slots={ledger.slots}
        lists={{ ...lists, contractsBySite }}
        perms={{ accounts: canManageSiteExpenseAccounts(user), admin: canAdminSiteExpense(user) }}
        mySlotIds={mySlotIds}
        showSite={false}
      />
      <Pager page={page} pageCount={ledger.pageCount} basePath={`/site-expense/sites/${siteId}`} params={{}} />
    </div>
  );
}
