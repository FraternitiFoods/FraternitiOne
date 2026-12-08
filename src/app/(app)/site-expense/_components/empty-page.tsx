import { PageHeader } from "@/components/page-header";
import { SiteExpenseSubNav, type SiteExpenseTabKey } from "./sub-nav";

/** Phase 1 shell: header + tabs + an empty-state card. Replaced page by page as the later phases land. */
export function EmptyPage({
  active,
  subtitle,
  emptyTitle,
  emptyText,
}: {
  active: SiteExpenseTabKey;
  subtitle: string;
  emptyTitle: string;
  emptyText: string;
}) {
  return (
    <div className="space-y-6">
      <PageHeader title="Site Expense" subtitle={subtitle} isFranchisee={false} />
      <SiteExpenseSubNav active={active} />
      <div className="rounded-xl bg-card p-10 text-center ring-1 ring-foreground/10">
        <h2 className="text-sm font-semibold">{emptyTitle}</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{emptyText}</p>
      </div>
    </div>
  );
}
