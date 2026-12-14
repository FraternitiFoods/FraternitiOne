import { Suspense, type ReactNode } from "react";
import { db } from "@/lib/db";
import { requireSiteExpenseUser } from "@/lib/site-expense/access";
import { ensureSiteExpSeed } from "@/lib/site-expense/seed-db";
import { PageHeader } from "@/components/page-header";
import { ModuleNav } from "./_components/module-nav";

export default async function SiteExpenseLayout({ children }: { children: ReactNode }) {
  await requireSiteExpenseUser();
  await ensureSiteExpSeed();
  const [pendingApprovals, problems] = await Promise.all([
    db.siteExpEntry.count({ where: { deletedAt: null, isAdvance: false, approvals: { none: {} } } }),
    db.siteExpFormSubmission.count({ where: { status: "ERROR" } }),
  ]);
  return (
    <div>
      <PageHeader title="Site Expense" subtitle="Site ke kharche, approvals, daily payment list, budget, godown aur contracts." isFranchisee={false} />
      <Suspense fallback={<div className="mb-5 h-10" />}>
        <ModuleNav badges={{ "/site-expense/desk": pendingApprovals, "/site-expense/health": problems }} />
      </Suspense>
      {children}
    </div>
  );
}
