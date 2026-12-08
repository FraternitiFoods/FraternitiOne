import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getTrackerEvidenceUploadUrl,
  getTrackerEvidenceViewUrl,
  headTrackerEvidenceObject,
  deleteTrackerEvidenceObject,
  isB2Configured,
} from "@/lib/storage";
import { BILL_KEY_PATTERN, LETTER_KEY_PATTERN, PROOF_KEY_PATTERN } from "@/lib/site-expense-files-rules";

/**
 * Private storage for Site Expense bills and payment proofs: the same Backblaze
 * B2 bucket and signed-URL approach as Site Tracker evidence (the storage.ts
 * helpers named "...TrackerEvidence..." are plain key-based B2 calls and are
 * reused as they are). Outside production, with no B2 credentials, files go
 * to `.local-uploads/` through a dev-only route so the whole flow can be
 * tried locally; in production missing credentials must fail loudly.
 */
export function isUsingLocalDevFallback(): boolean {
  return !isB2Configured() && process.env.NODE_ENV !== "production";
}

const LOCAL_ROOT = path.join(process.cwd(), ".local-uploads");

function assertSafeKey(key: string): void {
  if (!BILL_KEY_PATTERN.test(key) && !PROOF_KEY_PATTERN.test(key) && !LETTER_KEY_PATTERN.test(key)) {
    throw new Error(`Refusing to touch storage for an unexpected key shape: "${key}".`);
  }
}

function localPath(key: string): string {
  assertSafeKey(key);
  return path.join(LOCAL_ROOT, key);
}

/** `site-expense/bills/<userId>/<uuid>.<ext>`: the uploader's id is in the key, so only they can attach it. */
export function buildBillKey(params: { userId: string; extension: string }): string {
  return `site-expense/bills/${params.userId}/${randomUUID()}.${params.extension}`;
}

/** `site-expense/letters/<userId>/<uuid>.<ext>`: a contract's signed letter, attachable only by the uploader. */
export function buildLetterKey(params: { userId: string; extension: string }): string {
  return `site-expense/letters/${params.userId}/${randomUUID()}.${params.extension}`;
}

export function buildProofKey(params: { expenseId: string; extension: string }): string {
  return `site-expense/proofs/${params.expenseId}/${randomUUID()}.${params.extension}`;
}

export async function getExpenseUploadUrl(params: {
  key: string;
  contentType: string;
}): Promise<{ uploadUrl: string; devLocal: boolean }> {
  assertSafeKey(params.key);
  if (isUsingLocalDevFallback()) {
    return { uploadUrl: `/api/site-expense/files/dev-upload?key=${encodeURIComponent(params.key)}`, devLocal: true };
  }
  return { uploadUrl: await getTrackerEvidenceUploadUrl(params), devLocal: false };
}

/** True when the object exists and has exactly the size the browser reported. */
export async function verifyExpenseObject(params: { key: string; expectedSize: number }): Promise<boolean> {
  assertSafeKey(params.key);
  if (isUsingLocalDevFallback()) {
    try {
      return (await stat(localPath(params.key))).size === params.expectedSize;
    } catch {
      return false;
    }
  }
  const head = await headTrackerEvidenceObject({ key: params.key });
  return head !== null && head.sizeBytes === params.expectedSize;
}

export async function getExpenseViewUrl(key: string): Promise<string> {
  assertSafeKey(key);
  return getTrackerEvidenceViewUrl({ key });
}

export async function readLocalExpenseFile(key: string): Promise<Buffer> {
  return readFile(localPath(key));
}

export async function writeLocalExpenseFile(key: string, body: Buffer): Promise<void> {
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

export async function deleteExpenseObject(key: string): Promise<void> {
  assertSafeKey(key);
  if (isUsingLocalDevFallback()) {
    await rm(localPath(key), { force: true });
    return;
  }
  await deleteTrackerEvidenceObject({ key });
}
