import "server-only";

import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { FORGOTTEN_AFTER_HOURS } from "./close-days";
import { memberWhere, placeNameOf, SETTINGS_ID, type AttGroup } from "./groups";
import { hasRealEmail } from "./mobile";
import { buildReminder, type ReminderKind } from "./reminders-text";
import { dbDateOf, istDateKey } from "./rules";

/** Resend allows only a few requests per second. */
const GAP_MS = 600;

type Recipient = { id: string; name: string; email: string; site: string };

/** Only people who still have to do it: not checked in today (morning), or checked in and not out (evening). Never test supervisors. */
async function recipients(kind: ReminderKind, now: Date, group: AttGroup): Promise<Recipient[]> {
  const company = group === "COMPANY";
  const real = { ...memberWhere(group), isActive: true };
  const openDay = { status: "OPEN" as const, checkOutAt: null, checkInAt: { gte: new Date(now.getTime() - FORGOTTEN_AFTER_HOURS * 3_600_000) } };
  if (kind === "CHECK_OUT") {
    const days = await db.attDay.findMany({ where: { ...openDay, group, user: real }, select: { user: { select: { id: true, name: true, email: true } }, site: { select: { name: true } }, office: { select: { name: true } } } });
    return days.map((d) => ({ ...d.user, site: placeNameOf(d) }));
  }
  const today = dbDateOf(istDateKey(now));
  const users = await db.user.findMany({
    // Someone still checked in from last night (night shift) is on site: no "come and check in".
    where: {
      ...real,
      ...(company
        ? // On leave (full day or this half) or working from home: no "come and check in".
          { attOffices: { some: {} }, attLeaves: { none: { status: "APPROVED" as const, fromDate: { lte: today }, toDate: { gte: today }, OR: [{ half: null }, { half: "FIRST" as const }] } } }
        : { attSites: { some: {} } }),
      attDays: { none: { OR: [{ date: today }, openDay] } },
    },
    select: { id: true, name: true, email: true, attSites: { select: { site: { select: { name: true } } } }, attOffices: { select: { office: { select: { name: true } } } } },
  });
  return users.map((u) => ({ id: u.id, name: u.name, email: u.email, site: (company ? u.attOffices.map((o) => o.office.name) : u.attSites.map((s) => s.site.name)).join(", ") }));
}

/**
 * One person's failure never stops the others. If any failed this throws and the day is not stamped, so the next call tries
 * again; the idempotency key makes sure nobody who already got it gets a second one.
 */
export async function sendReminders(kind: ReminderKind, now: Date = new Date(), group: AttGroup = "SITE"): Promise<{ sent: number; noEmail: number }> {
  const dateKey = istDateKey(now);
  const all = await recipients(kind, now, group);
  const people = all.filter((p) => hasRealEmail(p.email));
  let failed = 0;
  for (const [i, p] of people.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, GAP_MS));
    try {
      await sendEmail({ to: [p.email], ...buildReminder(kind, p, group), idempotencyKey: `att-${group === "COMPANY" ? "company-" : ""}${kind}-${dateKey}-${p.id}` });
    } catch (e) {
      failed++;
      console.error("[attendance] reminder failed", kind, p.id, e);
    }
  }
  if (failed > 0) throw new Error(`${failed} of ${people.length} reminder(s) failed`);
  await db.attSetting.update({ where: { id: SETTINGS_ID[group] }, data: kind === "CHECK_IN" ? { lastCheckInReminderFor: dbDateOf(dateKey) } : { lastCheckOutReminderFor: dbDateOf(dateKey) } });
  return { sent: people.length, noEmail: all.length - people.length };
}

/** Settings "Send test to me": both reminders, exactly as a supervisor would see them. */
export async function sendTestReminders(to: string, name: string, group: AttGroup = "SITE"): Promise<void> {
  for (const kind of ["CHECK_IN", "CHECK_OUT"] as const) {
    const mail = buildReminder(kind, { name, site: group === "COMPANY" ? "Test office" : "Test site" }, group);
    await sendEmail({ to: [to], ...mail, subject: `[Test] ${mail.subject}` });
  }
}
