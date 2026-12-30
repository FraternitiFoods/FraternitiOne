import "server-only";

import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { buildGapEmail } from "./gap-alert-text";
import { dayWhere, placeKeyOf, placeNameOf, type AttGroup } from "./groups";
import { placeOf } from "./places";
import { loadPlaces } from "./places-data";
import { getAttendanceSettings } from "./settings";
import { gapAlertDue, MAX_TRACKING_HOURS } from "./tracking";

export type GapAlertResult = { status: "sent" | "skipped"; reason?: "tracking-off" | "no-recipients" | "none-due"; count: number };

/**
 * Run every few minutes by the scheduler. Emails the Admin list (the same one as the nightly summary) about supervisors who are
 * checked in with tracking but silent for `signalGapFlagMinutes`. One email per silence: `gapAlertedAt` is stamped only after the
 * email was accepted, so a failed send is simply retried on the next run. Throws if the email provider fails.
 */
export async function sendGapAlerts(now: Date = new Date(), group: AttGroup = "SITE"): Promise<GapAlertResult> {
  const settings = await getAttendanceSettings(group);
  if (!settings.liveTrackingEnabled) return { status: "skipped", reason: "tracking-off", count: 0 };
  if (settings.summaryEmails.length === 0) return { status: "skipped", reason: "no-recipients", count: 0 };

  const open = await db.attDay.findMany({
    where: { status: "OPEN", checkOutAt: null, checkInAt: { gte: new Date(now.getTime() - MAX_TRACKING_HOURS * 3_600_000) }, trackingTokenHash: { not: null }, ...dayWhere(group) },
    select: { id: true, siteId: true, officeId: true, lastLat: true, lastLng: true, checkInAt: true, lastPingAt: true, lastDistanceM: true, gapAlertedAt: true, user: { select: { name: true, username: true } }, site: { select: { name: true } }, office: { select: { name: true } } },
  });
  const due = open.filter((d) => gapAlertDue(d, now, settings.signalGapFlagMinutes));
  if (due.length === 0) return { status: "skipped", reason: "none-due", count: 0 };

  const places = await loadPlaces();
  const mail = buildGapEmail(
    due.map((d) => ({ name: d.user.name, mobile: d.user.username ?? "", siteName: placeNameOf(d), lastPingAt: d.lastPingAt, checkInAt: d.checkInAt, lastDistanceM: d.lastDistanceM, placeName: d.lastLat != null && d.lastLng != null ? (placeOf({ lat: d.lastLat, lng: d.lastLng }, placeKeyOf(d), places)?.name ?? null) : null })),
    now,
    settings.signalGapFlagMinutes,
    group,
  );
  await sendEmail({ to: settings.summaryEmails, subject: mail.subject, text: mail.text, html: mail.html });
  await db.attDay.updateMany({ where: { id: { in: due.map((d) => d.id) } }, data: { gapAlertedAt: now } });
  return { status: "sent", count: due.length };
}
