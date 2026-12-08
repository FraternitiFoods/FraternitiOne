import { forbidden } from "next/navigation";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import {
  canAdminSiteExpense,
  canApproveSiteExpense,
  canManageSiteExpenseAccounts,
  siteExpenseScope,
} from "@/lib/permissions";
import { ensureSiteExpenseReady, getEntryDesk, getExpenseLists, getVisibleSites } from "@/lib/site-expense-data";
import { parseEntryDeskFilters } from "@/lib/site-expense-input";
import { getContractChoicesBySite } from "@/lib/site-expense-contract-data";
import { todayInIst } from "@/lib/site-expense-calc";
import { PageHeader } from "@/components/page-header";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { ExpenseTable } from "../_components/expense-table";
import { TotalsStrip } from "../_components/totals-strip";
import { Pager } from "../_components/pager";
import { FiltersBar } from "./_components/filters-bar";

/** Handoff section 7: all sites' entries, newest on top, with filters. */
export default async function EntryDeskPage(props: PageProps<"/site-expense/entry-desk">) {
  const user = await requireSiteExpenseUser();
  if (siteExpenseScope(user) === "NONE") forbidden();
  await ensureSiteExpenseReady();

  const filters = parseEntryDeskFilters(await props.searchParams);
  const [desk, lists, sites] = await Promise.all([getEntryDesk(user, filters), getExpenseLists(), getVisibleSites(user)]);

  const contractsBySite = await getContractChoicesBySite(desk.rows.map((r) => r.siteId));
  const canApprove = canApproveSiteExpense(user);
  const mySlotIds = canApprove ? desk.slots.filter((s) => s.userId === user.id).map((s) => s.id) : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Site Expense" subtitle="All sites' entries in one place: approve and fix." isFranchisee={false} />
      <SiteExpenseSubNav active="entry-desk" />

      <FiltersBar filters={filters} sites={sites} payers={lists.payers} categories={lists.categories} today={todayInIst()} />
      <TotalsStrip totals={desk.totals} label="Entries (with these filters)" />

      {canApprove && mySlotIds.length === 0 && (
        <p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          You are not linked to an approver slot, so you can see the ticks but not tick them. Link your user to a slot in
          Settings.
        </p>
      )}

      <ExpenseTable
        rows={desk.rows}
        slots={desk.slots}
        lists={{ ...lists, contractsBySite }}
        perms={{ accounts: canManageSiteExpenseAccounts(user), admin: canAdminSiteExpense(user) }}
        mySlotIds={mySlotIds}
        showSite
      />
      <Pager
        page={filters.page}
        pageCount={desk.pageCount}
        basePath="/site-expense/entry-desk"
        params={{
          from: filters.from,
          to: filters.to,
          site: filters.siteId,
          payer: filters.payer,
          approval: filters.approval,
          category: filters.categoryId,
          photo: filters.photo,
          noTax: filters.noTaxInvoice ? "1" : null,
        }}
      />
    </div>
  );
}
