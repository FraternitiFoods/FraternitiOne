import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { Tx } from "./db-read";

/** A user-facing failure (shown as a message, not a crash). */
export class SiteExpError extends Error {}

export function fail(message: string): never {
  throw new SiteExpError(message);
}

export async function writeLog(
  tx: Tx,
  a: {
    actor: { id: string | null; name: string };
    entityType: string;
    entityId: string;
    entryId?: string | null;
    action: string;
    oldValue?: Prisma.InputJsonValue | null;
    newValue?: Prisma.InputJsonValue | null;
  }
) {
  await tx.siteExpAuditLog.create({
    data: {
      entityType: a.entityType,
      entityId: a.entityId,
      entryId: a.entryId ?? null,
      action: a.action,
      actorName: a.actor.name,
      actorUserId: a.actor.id,
      oldValue: a.oldValue ?? undefined,
      newValue: a.newValue ?? undefined,
    },
  });
}

/** Atomic counter (purchase refs, contract codes): safe when two people save at once. */
export async function nextCounter(tx: Tx, key: string): Promise<number> {
  const row = await tx.siteExpCounter.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return row.value;
}

/** Catch a Prisma unique violation. */
export function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

/**
 * Every Site Expense write runs in one interactive transaction. Prisma's default limit is 5 s, which a
 * multi-step write (e.g. an advance adjust: lock, 6 reads, 3 writes, log) can pass on a slow link to the
 * database, so the limit is raised here in one place.
 */
export function txn<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(fn, { timeout: 30_000, maxWait: 10_000 });
}
