import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSiteBoqUser } from "@/lib/site-boq-access";
import { db } from "@/lib/db";
import { canCreatePo } from "@/lib/permissions";
import { trackingStateOf, todayIst, isDelayedOverall } from "@/lib/po-tracking";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format";
import { SiteBoqSubNav } from "../../_components/sub-nav";
import { DispatchForm, EmailVendorButton, ExpectedDatesForm, FormLinkButton, ReceivingForm } from "../_components/tracking-forms";
import { dateInputValue } from "../_components/date-input";

const RECEIPT_LABEL = { FULL: "Fully received", PARTIAL: "Partially received", WITH_DAMAGE: "Received with damage" } as const;

/** One PO's tracking: expected dates, dispatch + receiving logs, the no-login form links, and the vendor email. */
export default async function PoTrackingDetailPage(props: PageProps<"/site-boq/tracking/[id]">) {
  const user = await requireSiteBoqUser();
  const { id } = await props.params;

  const po = await db.purchaseOrder.findUnique({
    where: { id },
    include: {
      site: { select: { name: true } },
      vendor: { select: { name: true } },
      category: { select: { displayName: true } },
      dispatches: { orderBy: { dispatchDate: "desc" } },
      receivings: { orderBy: { receivingDate: "desc" } },
    },
  });
  if (!po) notFound();

  const state = trackingStateOf({
    dispatches: po.dispatches,
    receivings: po.receivings,
    expectedDispatchOn: po.expectedDispatchOn,
    expectedDeliveryOn: po.expectedDeliveryOn,
    today: todayIst(),
  });
  const canEdit = canCreatePo(user);

  return (
    <div className="space-y-6">
      <PageHeader title="Site BOQ" subtitle="Rate sheet, quantities and purchase orders." isFranchisee={false} />
      <SiteBoqSubNav active="tracking" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">{po.poNumber}</h1>
          <p className="text-sm text-muted-foreground">
            {po.site.name} &middot; {po.category.displayName} &middot; {po.vendor.name} &middot; {formatCurrency(Number(po.total), 2)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={isDelayedOverall(state.overall) ? "destructive" : "outline"}>
            {state.overall}
            {state.daysDelayed ? ` (${state.daysDelayed}d)` : ""}
          </Badge>
          <Button nativeButton={false} variant="outline" size="sm" render={<Link href={`/site-boq/purchase-orders/${po.id}`} prefetch={false} />}>
            View PO
          </Button>
          <Button nativeButton={false} variant="outline" size="sm" render={<Link href="/site-boq/tracking" prefetch={false} />}>
            Back
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expected dates</CardTitle>
          </CardHeader>
          <CardContent>
            {canEdit ? (
              <ExpectedDatesForm poId={po.id} expectedDispatchOn={dateInputValue(po.expectedDispatchOn)} expectedDeliveryOn={dateInputValue(po.expectedDeliveryOn)} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Dispatch {formatDate(po.expectedDispatchOn)} &middot; Delivery {formatDate(po.expectedDeliveryOn)}
              </p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              The dispatcher is reminded the day before the expected dispatch date, and the site supervisor the day before the expected delivery date.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Form links &amp; vendor email</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {canEdit ? (
              <>
                <FormLinkButton poId={po.id} kind="DISPATCH" label="Create dispatch form link" />
                <FormLinkButton poId={po.id} kind="RECEIVING" label="Create receiving form link" />
                <EmailVendorButton poId={po.id} />
                <p className="text-xs text-muted-foreground">
                  Links open a form without login and expire automatically. Emails are only logged until an Admin turns on LIVE sending in Tracking settings.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Only PO roles can create links or send email.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>Dispatch: {state.dispatch}</p>
            <p>Receiving: {state.receiving}</p>
            <p>Overall: {state.overall}</p>
            <p className="text-xs text-muted-foreground">Vendor emailed: {po.vendorMailSentAt ? formatDate(po.vendorMailSentAt) : "not yet"}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dispatch log</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Truck</TableHead>
                  <TableHead className="text-right">Charges</TableHead>
                  <TableHead>Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {po.dispatches.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                      No dispatch recorded yet.
                    </TableCell>
                  </TableRow>
                )}
                {po.dispatches.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>{formatDate(d.dispatchDate)}</TableCell>
                    <TableCell>{d.type === "FULL" ? "Full" : "Partial"}</TableCell>
                    <TableCell className="text-muted-foreground">{[d.truckNumber, d.truckCapacity].filter(Boolean).join(" / ") || "—"}</TableCell>
                    <TableCell className="text-right">{d.transportCharges === null ? "—" : formatCurrency(Number(d.transportCharges), 2)}</TableCell>
                    <TableCell className="text-muted-foreground">{d.remarks || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {canEdit && <DispatchForm poId={po.id} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receiving log</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>Received</TableHead>
                  <TableHead>Supervisor</TableHead>
                  <TableHead>Damage / remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {po.receivings.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                      Nothing received yet.
                    </TableCell>
                  </TableRow>
                )}
                {po.receivings.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{formatDate(r.receivingDate)}</TableCell>
                    <TableCell>{RECEIPT_LABEL[r.type]}</TableCell>
                    <TableCell className="text-muted-foreground">{r.supervisorName || "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{[r.damageDetails, r.remarks].filter(Boolean).join(" · ") || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {canEdit && <ReceivingForm poId={po.id} />}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
