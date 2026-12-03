import { PrismaClient } from "@prisma/client";
import { wakeWithRetry } from "@/lib/db-wake";

// Standard Next.js dev-mode singleton: without this, hot-reload would create
// a new PrismaClient (and a new DB connection pool) on every file save.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

const WARM_FOR_MS = 60_000;
let lastOkAt = 0;
let inFlight: Promise<void> | null = null;

/**
 * Call this at the FIRST database touch of a request (session lookup, login, public token pages, cron). The Neon Free
 * compute sleeps after 5 idle minutes; this wakes it with a few retries instead of letting the first query fail with
 * "Something went wrong". Free when the DB is already warm (skipped for 60 s after a success). Concurrent callers share
 * one probe. If the DB is truly down it throws the original error, exactly like an unguarded query would.
 */
export function ensureDbAwake(): Promise<void> {
  if (Date.now() - lastOkAt < WARM_FOR_MS) return Promise.resolve();
  inFlight ??= wakeWithRetry(() => db.$queryRaw`SELECT 1`)
    .then(() => {
      lastOkAt = Date.now();
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
