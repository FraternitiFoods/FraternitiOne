import { forbidden } from "next/navigation";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canSubmitSiteExpense } from "@/lib/permissions";
import { ensureSiteExpenseReady, getExpenseLists, getUsableSites } from "@/lib/site-expense-data";
import { todayInIst } from "@/lib/site-expense-calc";
import { PageHeader } from "@/components/page-header";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { NewExpenseForm } from "./_components/new-expense-form";

/** Handoff section 6: one mobile-first screen for a supervisor to enter one expense. */
export default async function NewExpensePage() {
  const user = await requireSiteExpenseUser();
  if (!canSubmitSiteExpense(user)) forbidden();
  await ensureSiteExpenseReady();

  const [sites, lists] = await Promise.all([getUsableSites(user), getExpenseLists()]);

  return (
    <div className="space-y-6">
      <PageHeader title="Site Expense" subtitle="Enter one expense: site, what, how much, bill photo." isFranchisee={false} />
      <SiteExpenseSubNav active="new" />
      {sites.length === 0 ? (
        <div className="rounded-xl bg-card p-10 text-center ring-1 ring-foreground/10">
          <h2 className="text-sm font-semibold">No sites available</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            You can&apos;t add expenses to any site yet. Ask an Admin to give you access in Site Expense settings.
          </p>
        </div>
      ) : (
        <NewExpenseForm
          sites={sites}
          categories={lists.categories.filter((c) => c.formGroup !== "NONE")}
          payers={lists.payers}
          modes={lists.modes}
          defaultName={user.name}
          today={todayInIst()}
        />
      )}
    </div>
  );
}
