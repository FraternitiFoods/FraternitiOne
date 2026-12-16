import "server-only";

import { db } from "@/lib/db";
import type { AttSetting } from "@prisma/client";

export { windowsOf } from "./settings-shape";
export type { PresenceWindow } from "./rules";

/** The single settings row; created with the schema defaults on first read. */
export async function getAttendanceSettings(): Promise<AttSetting> {
  return db.attSetting.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
}
