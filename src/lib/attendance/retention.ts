import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ATT_GROUPS, settingsUpsert } from "./groups";

/** Photos older than `photoRetentionDays` are deleted from storage; the event row stays (docs/attendance-plan.md section 7). */
export const retentionCutoff = (now: Date, days: number): Date => new Date(now.getTime() - days * 24 * 3_600_000);

/**
 * Deletes old selfies + thumbnails and nulls their keys. A key is only nulled after its object delete succeeded, so a
 * storage hiccup is simply retried by the next daily run. `limit` keeps one run short. `deleteObject` is injectable for tests.
 */
export async function purgeOldPhotos(params: {
  now?: Date;
  limit?: number;
  deleteObject: (key: string) => Promise<void>;
}): Promise<{ purged: number; failed: number }> {
  const now = params.now ?? new Date();
  const settings = await Promise.all(ATT_GROUPS.map((group) => db.attSetting.upsert(settingsUpsert(group))));
  const old = await db.attEvent.findMany({
    where: {
      AND: [
        { OR: ATT_GROUPS.map((group, i) => ({ day: { group }, serverTime: { lt: retentionCutoff(now, settings[i].photoRetentionDays) } })) },
        { OR: [{ photoKey: { not: null } }, { thumbKey: { not: null } }] },
      ],
    },
    select: { id: true, photoKey: true, thumbKey: true },
    orderBy: { serverTime: "asc" },
    take: params.limit ?? 300,
  });
  let purged = 0;
  let failed = 0;
  for (const e of old) {
    try {
      if (e.photoKey) await params.deleteObject(e.photoKey);
      if (e.thumbKey) await params.deleteObject(e.thumbKey);
      await db.attEvent.update({ where: { id: e.id }, data: { photoKey: null, thumbKey: null } });
      purged++;
    } catch (err) {
      failed++;
      console.error("[attendance] photo purge failed", e.id, err);
    }
  }
  return { purged, failed };
}

/** Live-tracking breadcrumbs older than `breadcrumbRetentionDays` are deleted, but only once the day's breakup is saved (saveBreakups). */
export async function purgeOldPings(now: Date = new Date()): Promise<{ purged: number }> {
  const purged = await Promise.all(
    ATT_GROUPS.map(async (group) => {
      const settings = await db.attSetting.upsert(settingsUpsert(group));
      return (await db.attLocationPing.deleteMany({ where: { day: { group, locationBreakup: { not: Prisma.DbNull } }, recordedAt: { lt: retentionCutoff(now, settings.breadcrumbRetentionDays) } } })).count;
    }),
  );
  return { purged: purged.reduce((a, b) => a + b, 0) };
}
