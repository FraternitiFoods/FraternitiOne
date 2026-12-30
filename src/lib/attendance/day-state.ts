import type { AttDay } from "@prisma/client";
import { db } from "@/lib/db";
import { dbDateOf, istDateKey, windowStatuses, type WindowStatus } from "./rules";
import type { AttGroup } from "./groups";
import { windowsOf } from "./settings-shape";

/** Night-shift rule: an unclosed day from before midnight is still "the active day" for 18 hours. */
export const ACTIVE_DAY_HOURS = 18;

/**
 * The day a supervisor is working right now: today's day, else an earlier day that is still open (checked in within
 * the last 18 hours, never closed). Same rule for the home screen and for saving events.
 */
export async function findActiveDay(userId: string, now: Date, group: AttGroup = "SITE"): Promise<AttDay | null> {
  const today = istDateKey(now);
  const todays = await db.attDay.findUnique({ where: { userId_date: { userId, date: dbDateOf(today) } } });
  if (todays) return todays.group === group ? todays : null;
  return db.attDay.findFirst({
    where: { userId, group, status: "OPEN", checkOutAt: null, date: { lt: dbDateOf(today) }, checkInAt: { gte: new Date(now.getTime() - ACTIVE_DAY_HOURS * 3_600_000) } },
    orderBy: { date: "desc" },
  });
}

export const dayKeyOf = (day: Pick<AttDay, "date">): string => day.date.toISOString().slice(0, 10);

/** Window states of one day, from the day row, its PRESENCE events and the settings windows JSON. */
export async function statusesForDay(day: AttDay, presenceWindowsJson: unknown, now: Date): Promise<{ statuses: WindowStatus[]; presenceIdx: number[] }> {
  const events = await db.attEvent.findMany({ where: { dayId: day.id, type: "PRESENCE" }, select: { windowIndex: true } });
  const presenceIdx = events.flatMap((e) => (e.windowIndex === null ? [] : [e.windowIndex]));
  const statuses = windowStatuses({ dateKey: dayKeyOf(day), now, windows: windowsOf(presenceWindowsJson), checkInAt: day.checkInAt, checkOutAt: day.checkOutAt, presenceIdx });
  return { statuses, presenceIdx };
}
