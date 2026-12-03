import { createHash, randomBytes } from "node:crypto";

/**
 * No-login PO form links (replace the sheet's per-PO Google Forms). The raw
 * token (32 random bytes, base64url) exists only inside the emailed / copied
 * link; the database keeps just its SHA-256, so a database leak cannot be used
 * to open a form. One token = one PO + one kind (dispatch or receiving).
 */
export function newRawToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** A token shape check before touching the DB: base64url of 32 bytes is 43 chars. */
export function looksLikeToken(raw: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(raw);
}

export function isTokenUsable(row: { expiresAt: Date; revokedAt: Date | null }, now: Date): boolean {
  return row.revokedAt === null && row.expiresAt.getTime() > now.getTime();
}
