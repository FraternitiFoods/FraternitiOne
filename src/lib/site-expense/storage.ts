import "server-only";

import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getTrackerEvidenceUploadUrl,
  getTrackerEvidenceViewUrl,
  headTrackerEvidenceObject,
  isB2Configured,
} from "@/lib/storage";
import { FILE_KEY_PATTERN } from "./files-rules";

/**
 * Site Expense website uploads use the storage Fraterniti One already has (Backblaze B2, private,
 * short-lived signed URLs). The low-level calls in lib/storage.ts are plain "key in, URL out" helpers
 * (named after the Site Tracker, their first user). With B2 credentials blank and outside production,
 * files go to .local-uploads/ so the flow can be tried locally; production never falls back silently.
 */
const localFallbackActive = () => !isB2Configured() && process.env.NODE_ENV !== "production";
const ROOT = path.join(process.cwd(), ".local-uploads");

function localPath(key: string): string {
  if (!FILE_KEY_PATTERN.test(key)) throw new Error(`Unexpected storage key: ${key}`);
  return path.join(ROOT, key);
}

export function isLocalFallback(): boolean {
  return localFallbackActive();
}

export async function getUploadTarget(key: string, contentType: string): Promise<{ uploadUrl: string; devLocal: boolean }> {
  if (localFallbackActive()) return { uploadUrl: `/api/site-expense/files/dev-upload?key=${encodeURIComponent(key)}`, devLocal: true };
  return { uploadUrl: await getTrackerEvidenceUploadUrl({ key, contentType }), devLocal: false };
}

export async function verifyUploaded(key: string, expectedSize: number): Promise<boolean> {
  if (localFallbackActive()) {
    try {
      return (await stat(localPath(key))).size === expectedSize;
    } catch {
      return false;
    }
  }
  const head = await headTrackerEvidenceObject({ key });
  return head !== null && head.sizeBytes === expectedSize;
}

export async function viewUrl(key: string): Promise<string> {
  return getTrackerEvidenceViewUrl({ key });
}

export async function readLocal(key: string): Promise<Buffer> {
  return readFile(localPath(key));
}

export async function writeLocal(key: string, body: Buffer): Promise<void> {
  const p = localPath(key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, body);
}
