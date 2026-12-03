/**
 * Cold-start handling for the database (pure logic, no Prisma import — unit-tested in db-wake.test.ts).
 *
 * Production runs on a Neon FREE compute that scales to zero after 5 idle minutes. The first request afterwards has
 * to wake it (1-3 s, occasionally longer); Prisma's default 5 s connect timeout plus "no retry" turned that into the
 * "Something went wrong" page. `wakeWithRetry` runs a cheap probe and retries ONLY connection-level errors (the query
 * never reached the database, so retrying is always safe) inside a time budget that fits a Vercel Hobby function.
 */

const TRANSIENT_CODES = new Set(["P1001", "P1002", "P1008", "P1017"]);
const TRANSIENT_MESSAGE =
  /Can't reach database server|closed the connection|Connection terminated|Timed out fetching a new connection|terminating connection|ECONNRESET|ETIMEDOUT/i;

export function isTransientDbError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; errorCode?: unknown; message?: unknown };
  if (typeof e.code === "string" && TRANSIENT_CODES.has(e.code)) return true;
  if (typeof e.errorCode === "string" && TRANSIENT_CODES.has(e.errorCode)) return true;
  return typeof e.message === "string" && TRANSIENT_MESSAGE.test(e.message);
}

export type WakeOptions = {
  /** Max probe attempts (default 3). */
  attempts?: number;
  /** Wait before attempt 2, 3, ... (default 1 s, 2 s). */
  delaysMs?: number[];
  /** No new attempt starts once this much time has passed since the first one began (default 8 s, Hobby limit is 10 s). */
  budgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

/** Runs `probe` until it succeeds. Throws the ORIGINAL error if it is not transient or the attempts/budget run out. */
export async function wakeWithRetry(probe: () => Promise<unknown>, options: WakeOptions = {}): Promise<void> {
  const attempts = options.attempts ?? 3;
  const delaysMs = options.delaysMs ?? [1000, 2000];
  const budgetMs = options.budgetMs ?? 8000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;

  const startedAt = now();
  for (let attempt = 1; ; attempt++) {
    try {
      await probe();
      return;
    } catch (error) {
      const delay = delaysMs[Math.min(attempt - 1, delaysMs.length - 1)] ?? 1000;
      const outOfTime = now() - startedAt + delay >= budgetMs;
      if (!isTransientDbError(error) || attempt >= attempts || outOfTime) throw error;
      await sleep(delay);
    }
  }
}
