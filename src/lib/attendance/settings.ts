import "server-only";

import { db } from "@/lib/db";
import type { AttSetting } from "@prisma/client";
import { settingsUpsert, type AttGroup } from "./groups";

export { windowsOf } from "./settings-shape";
export type { PresenceWindow } from "./rules";

/** The settings row of a group; created with its defaults on first read. */
export async function getAttendanceSettings(group: AttGroup = "SITE"): Promise<AttSetting> {
  return db.attSetting.upsert(settingsUpsert(group));
}
