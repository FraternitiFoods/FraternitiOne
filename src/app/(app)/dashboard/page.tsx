import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canViewAllDashboardSites, canCreateDashboardSite } from "@/lib/permissions";
import { getDashboardRanking, getAssignedSiteName } from "@/lib/dashboard-data";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PieChart } from "@/components/pie-chart";
import { statusItems } from "@/lib/pie-chart";
import { CreateSiteDialog } from "./_components/create-site-dialog";

/** Dashboard home (dashboard-sheet-sync-plan.md section 6): site-wise ranking, high to low. */
export default async function DashboardHomePage() {
  const user = await requireUser();
  const isFranchisee = !canViewAllDashboardSites(user);

  if (isFranchisee) {
    const assignedSiteName = await getAssignedSiteName(user.id);
    if (assignedSiteName) redirect(`/dashboard/${encodeURIComponent(assignedSiteName)}`);

    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" isFranchisee={isFranchisee} />
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No site has been assigned to your account yet. Ask an Admin to assign one.
          </CardContent>
        </Card>
      </div>
    );
  }

  const ranking = await getDashboardRanking();
  const canCreate = canCreateDashboardSite(user);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="Site-wise progress across all 13 stages."
        isFranchisee={isFranchisee}
        action={canCreate ? <CreateSiteDialog trigger={<Button size="sm">New site</Button>} /> : undefined}
      />

      {ranking.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {canCreate ? "No sites yet. Create one to get started." : "No sites yet."}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ranking.map((site, i) => {
          const pct = Math.round(site.pct * 100);
          const hasSteps = site.total > 0;
          return (
            // prefetch off: one card per site, and each prefetch re-renders the (app) layout + a DB session lookup on the server.
            <Link key={site.name} href={`/dashboard/${encodeURIComponent(site.name)}`} prefetch={false} className="block">
              <Card className="h-full transition-colors hover:ring-foreground/20">
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 text-sm font-medium text-muted-foreground">#{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{site.name}</span>
                    <span className="shrink-0 text-sm font-semibold">{pct}%</span>
                  </div>
                  <PieChart
                    items={statusItems(site)}
                    centerValue={hasSteps ? `${pct}%` : "—"}
                    centerLabel={hasSteps ? "complete" : "No steps"}
                    ariaLabel={`${site.name}: ${site.completed} completed, ${site.inProgress} in progress, ${site.notStarted} not started, out of ${site.total} steps`}
                    size={150}
                    legend="compact"
                    focusable={false}
                  />
                  <p className="text-center text-xs text-muted-foreground">
                    {site.completed} of {site.total} steps complete
                  </p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
