import "server-only";

import { db } from "@/lib/db";
import { getAppSettings } from "@/lib/app-settings";
import { getTrackingRows } from "@/lib/po-tracking-data";
import {
  deliveryReminderDue,
  dispatchReminderDue,
  dispatchStatusOf,
  isDelayedOverall,
  receivingStatusOf,
  todayIst,
} from "@/lib/po-tracking";
import { deliverMail, issueTrackLink } from "@/lib/po-mail";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "—");

/**
 * The daily tracking run (Vercel cron, ~9 AM IST; sheet triggers
 * trkSendPendingPOs + trkSendDelayReport):
 *   - dispatcher reminder 1 day before the expected dispatch date, with the dispatch form link
 *   - site supervisor reminder 1 day before the expected delivery date, with the receiving form link
 *   - one delay report to the follow-up address listing Dispatch / Delivery Delayed POs
 * Each PO reminder goes out once. In LOG_ONLY email mode (default) nothing is
 * sent: deliverMail only writes NotificationLog, and the "sent" flag is still
 * set so the log shows what a LIVE run would have done exactly once.
 */
export async function runTrackingJobs(now: Date = new Date()) {
  const settings = await getAppSettings();
  const today = todayIst(now);
  const summary = { dispatchReminders: 0, deliveryReminders: 0, delayReport: false, skipped: [] as string[] };

  const pos = await db.purchaseOrder.findMany({
    where: { OR: [{ expectedDispatchOn: { not: null } }, { expectedDeliveryOn: { not: null } }] },
    include: {
      site: { select: { id: true, name: true } },
      vendor: { select: { name: true } },
      category: { select: { displayName: true } },
      lines: { select: { nameSnapshot: true, qty: true, remarkSize: true } },
      dispatches: { select: { type: true } },
      receivings: { select: { type: true } },
    },
  });

  for (const po of pos) {
    const itemsText = po.lines.map((l) => `- ${l.nameSnapshot}: ${Number(l.qty)}${l.remarkSize ? ` (${l.remarkSize})` : ""}`).join("\n");

    if (
      dispatchReminderDue({
        expectedDispatchOn: po.expectedDispatchOn,
        alreadySent: po.dispatchMailSentAt !== null,
        dispatch: dispatchStatusOf(po.dispatches),
        today,
      })
    ) {
      if (!settings.trackDispatcherEmail) {
        summary.skipped.push(`${po.poNumber}: dispatcher email is not set`);
      } else {
        const link = await issueTrackLink(po.id, "DISPATCH");
        const text = `Dear ${settings.trackDispatcherName || "Dispatcher"},\n\nPO ${po.poNumber} (${po.vendor.name} to ${po.site.name}, ${po.category.displayName}) is due for dispatch on ${day(po.expectedDispatchOn)}.\n\nItems:\n${itemsText}\n\nPlease fill the dispatch form: ${link}\n`;
        const r = await deliverMail({
          templateKey: "po-dispatch-reminder",
          to: [settings.trackDispatcherEmail],
          cc: settings.trackCc,
          subject: `Dispatch due: ${po.poNumber} - ${po.site.name}`,
          text,
          html: `<p>${esc(text).replace(/\n/g, "<br>")}</p>`,
        });
        if (r.status !== "FAILED") {
          await db.purchaseOrder.update({ where: { id: po.id }, data: { dispatchMailSentAt: now } });
          summary.dispatchReminders++;
        } else summary.skipped.push(`${po.poNumber}: ${r.error}`);
      }
    }

    if (
      deliveryReminderDue({
        expectedDeliveryOn: po.expectedDeliveryOn,
        alreadySent: po.deliveryMailSentAt !== null,
        receiving: receivingStatusOf(po.receivings),
        today,
      })
    ) {
      const supervisor = settings.trackSupervisors.find((s) => s.siteId === po.site.id);
      if (!supervisor || supervisor.emails.length === 0) {
        summary.skipped.push(`${po.poNumber}: no supervisor email set for ${po.site.name}`);
      } else {
        const link = await issueTrackLink(po.id, "RECEIVING");
        const text = `Dear ${supervisor.name || "Supervisor"},\n\nPO ${po.poNumber} (${po.vendor.name}, ${po.category.displayName}) is expected at ${po.site.name} on ${day(po.expectedDeliveryOn)}.\n\nItems:\n${itemsText}\n\nWhen the material arrives, please fill the receiving form: ${link}\n`;
        const r = await deliverMail({
          templateKey: "po-receiving-reminder",
          to: supervisor.emails,
          cc: settings.trackCc,
          subject: `Delivery expected: ${po.poNumber} - ${po.site.name}`,
          text,
          html: `<p>${esc(text).replace(/\n/g, "<br>")}</p>`,
        });
        if (r.status !== "FAILED") {
          await db.purchaseOrder.update({ where: { id: po.id }, data: { deliveryMailSentAt: now } });
          summary.deliveryReminders++;
        } else summary.skipped.push(`${po.poNumber}: ${r.error}`);
      }
    }
  }

  // Delay report: one mail, most delayed first.
  const delayed = (await getTrackingRows({ pendingOnly: true })).filter((r) => isDelayedOverall(r.state.overall));
  if (delayed.length && settings.trackFollowUpEmail) {
    const lines = delayed.map((r) => `${r.poNumber} | ${r.siteName} | ${r.vendorName} | ${r.state.overall} | ${r.state.daysDelayed} day(s)`);
    const text = `Delayed purchase orders (${delayed.length}):\n\nPO | Site | Vendor | Status | Delay\n${lines.join("\n")}\n`;
    const r = await deliverMail({
      templateKey: "po-delay-report",
      to: [settings.trackFollowUpEmail],
      cc: settings.trackCc,
      subject: `PO delay report - ${delayed.length} delayed`,
      text,
      html: `<pre>${esc(text)}</pre>`,
    });
    summary.delayReport = r.status !== "FAILED";
    if (r.status === "FAILED") summary.skipped.push(`delay report: ${r.error}`);
  } else if (delayed.length) {
    summary.skipped.push("delay report: follow-up email is not set");
  }

  return summary;
}
