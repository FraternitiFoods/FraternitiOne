import Link from "next/link";
import { forbidden } from "next/navigation";
import { requireSiteBoqUser } from "@/lib/site-boq-access";
import { getActiveSites } from "@/lib/boq-data";
import { getAppSettings } from "@/lib/app-settings";
import { canEditSettings } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { SiteBoqSubNav } from "../../_components/sub-nav";
import { TrackingSettingsForm } from "./_components/tracking-settings-form";

/** PO tracking settings (the sheet's "PO Track Settings" tab) + the email on/off switch. Admin only. */
export default async function TrackingSettingsPage() {
  const user = await requireSiteBoqUser();
  if (!canEditSettings(user)) forbidden();

  const [settings, sites] = await Promise.all([getAppSettings(), getActiveSites()]);
  const supBySite = new Map(settings.trackSupervisors.map((s) => [s.siteId, s]));

  return (
    <div className="space-y-6">
      <PageHeader title="Site BOQ" subtitle="Rate sheet, quantities and purchase orders." isFranchisee={false} />
      <SiteBoqSubNav active="tracking" />
      <div>
        <Button nativeButton={false} variant="outline" size="sm" render={<Link href="/site-boq/tracking" prefetch={false} />}>
          Back to tracking
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">PO tracking settings</CardTitle>
        </CardHeader>
        <CardContent>
          <TrackingSettingsForm
            initial={{
              trackDispatcherName: settings.trackDispatcherName,
              trackDispatcherEmail: settings.trackDispatcherEmail,
              trackFollowUpEmail: settings.trackFollowUpEmail,
              trackCc: settings.trackCc.join(", "),
              emailMode: settings.emailMode,
              trackLinkDays: settings.trackLinkDays,
              siteBrands: settings.siteBrands.join(", "),
            }}
            supervisors={sites.map((s) => ({
              siteId: s.id,
              siteName: s.name,
              name: supBySite.get(s.id)?.name ?? "",
              emails: (supBySite.get(s.id)?.emails ?? []).join(", "),
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
