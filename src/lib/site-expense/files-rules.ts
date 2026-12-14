import { randomUUID } from "node:crypto";

/** Uploads inside the website (proofs, contract letters): image or PDF, max 10 MB (handoff 5.11). */
export const ALLOWED_FILE_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type FileKind = "entry-proof" | "token-proof" | "contract-letter";
export const FILE_KINDS: readonly FileKind[] = ["entry-proof", "token-proof", "contract-letter"];

export function validateFile(input: { mimeType: string; sizeBytes: number }): { ok: true; extension: string } | { ok: false; error: string } {
  const ext = ALLOWED_FILE_MIME[input.mimeType];
  if (!ext) return { ok: false, error: "Sirf image (JPG / PNG / WebP) ya PDF chalegi." };
  if (!(input.sizeBytes > 0)) return { ok: false, error: "File khaali hai." };
  if (input.sizeBytes > MAX_FILE_BYTES) return { ok: false, error: "File 10 MB se badi hai." };
  return { ok: true, extension: ext };
}

export function buildFileKey(kind: FileKind, extension: string): string {
  return `site-expense/${kind}/${randomUUID()}.${extension}`;
}

/** Keys are always server-made in this exact shape; anything else never touches storage. */
export const FILE_KEY_PATTERN = /^site-expense\/(entry-proof|token-proof|contract-letter)\/[a-zA-Z0-9-]+\.(jpg|png|webp|pdf)$/;

export function isOwnFileKey(key: string, kind: FileKind): boolean {
  return FILE_KEY_PATTERN.test(key) && key.startsWith(`site-expense/${kind}/`);
}
