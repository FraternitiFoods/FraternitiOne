import Link from "next/link";
import { requireSiteBoqUser } from "@/lib/site-boq-access";
import { getTrackingRows } from "@/lib/po-tracking-data";
import { isDelayedOverall } from "@/lib/po-tracking";
import { canEditSettings } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format";
import { SiteBoqSubNav } from "../_components/sub-nav";

/** The sheet's PO Tracker + "Pending & Delayed" tab. Default view = Pending & Delayed (everything not yet Received, most delayed first). */
export default async function PoTrackingPage(props: PageProps<"/site-boq/tracking">) {
  const user = await requireSiteBoqUser();
  const searchParams = await props.searchParams;
  const all = searchParams.view === "all";

  const rows = await getTrackingRows({ pendingOnly: !all });

  return (
    <div className="space-y-6">
      <PageHeader title="Site BOQ" subtitle="Rate sheet, quantities and purchase orders." isFranchisee={false} />
      <SiteBoqSubNav active="tracking" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          <Button nativeButton={false} size="sm" variant={all ? "outline" : "default"} render={<Link href="/site-boq/tracking" prefetch={false} />}>
            Pending &amp; Delayed
          </Button>
          <Button nativeButton={false} size="sm" variant={all ? "default" : "outline"} render={<Link href="/site-boq/tracking?view=all" prefetch={false} />}>
            All POs
          </Button>
        </div>
        {canEditSettings(user) && (
          <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/site-boq/tracking/settings" prefetch={false} />}>
            Tracking settings
          </Button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>PO</TableHead>
              <TableHead>Site</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Items</TableHead>
              <TableHead>Expected dispatch</TableHead>
              <TableHead>Expected delivery</TableHead>
              <TableHead>Dispatch</TableHead>
              <TableHead>Receiving</TableHead>
              <TableHead>Overall</TableHead>
              <TableHead className="text-right">Days delayed</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={12} className="text-center text-sm text-muted-foreground">
                  {all ? "No purchase orders yet." : "Nothing pending — every PO is received."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  <Link href={`/site-boq/tracking/${r.id}`} prefetch={false} className="underline-offset-2 hover:underline">
                    {r.poNumber}
                  </Link>
                </TableCell>
                <TableCell>{r.siteName}</TableCell>
                <TableCell className="text-muted-foreground">{r.vendorName}</TableCell>
                <TableCell className="text-muted-foreground">{r.categoryName}</TableCell>
                <TableCell className="text-right">{r.itemCount}</TableCell>
                <TableCell className="text-muted-foreground">{formatDate(r.expectedDispatchOn)}</TableCell>
                <TableCell className="text-muted-foreground">{formatDate(r.expectedDeliveryOn)}</TableCell>
                <TableCell>{r.state.dispatch}</TableCell>
                <TableCell>{r.state.receiving}</TableCell>
                <TableCell>
                  <Badge variant={isDelayedOverall(r.state.overall) ? "destructive" : "outline"}>{r.state.overall}</Badge>
                </TableCell>
                <TableCell className="text-right">{r.state.daysDelayed || "—"}</TableCell>
                <TableCell className="text-right">{formatCurrency(r.total, 2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
