import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { deleteTrackerEvidenceObject, getTrackerEvidenceViewUrl, isB2Configured, uploadDocument } from "@/lib/storage";
import { istDateKey } from "./rules";

/**
 * Attendance selfies: private B2 bucket, key `attendance/YYYY-MM/<uuid>.jpg`, presigned GET on view (docs/attendance-plan.md
 * sections 7, 11). The DB stores only the key. Outside production with no B2 credentials it falls back to `.local-uploads/`
 * (same policy as tracker-storage.ts); in production a missing config fails loudly. The B2 helpers named "TrackerEvidence"
 * are plain key-based presign/delete calls.
 */
const ROOT = path.join(process.cwd(), ".local-uploads");
const SAFE_KEY = /^attendance\/\d{4}-\d{2}\/[0-9a-f-]{36}(-t)?\.jpg$/;

const localDevFallback = () => !isB2Configured() && process.env.NODE_ENV !== "production";

export function buildAttendancePhotoKey(now: Date = new Date()): string {
  return `attendance/${istDateKey(now).slice(0, 7)}/${randomUUID()}.jpg`;
}

/** Key of the small thumbnail that belongs to a photo key. */
export const thumbKeyOf = (photoKey: string): string => photoKey.replace(/\.jpg$/, "-t.jpg");

function localPath(key: string): string {
  if (!SAFE_KEY.test(key)) throw new Error("Unexpected attendance photo key.");
  return path.join(ROOT, key);
}

export async function putAttendancePhoto(key: string, body: Buffer): Promise<void> {
  if (localDevFallback()) {
    const p = localPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
    return;
  }
  await uploadDocument({ key, body, contentType: "image/jpeg" });
}

export async function deleteAttendancePhoto(key: string): Promise<void> {
  if (localDevFallback()) return void (await rm(localPath(key), { force: true }));
  await deleteTrackerEvidenceObject({ key });
}

/** `{ url }` = short-lived presigned B2 link; `{ bytes }` = local dev fallback. */
export async function viewAttendancePhoto(key: string): Promise<{ url: string } | { bytes: Buffer }> {
  if (localDevFallback()) return { bytes: await readFile(localPath(key)) };
  return { url: await getTrackerEvidenceViewUrl({ key }) };
}
