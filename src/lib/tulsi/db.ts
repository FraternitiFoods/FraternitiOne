import "server-only";
import { PrismaClient } from "@tulsi-db/client";

// Lazy: the build and every non-Tulsi page must work when TULSI_DATABASE_URL is missing.
const globalForTulsi = globalThis as unknown as { tulsiPrisma: PrismaClient | undefined };

export function isTulsiConfigured(): boolean {
  return Boolean(process.env.TULSI_DATABASE_URL);
}

export function getTulsiDb(): PrismaClient {
  if (!process.env.TULSI_DATABASE_URL) throw new Error("TULSI_DATABASE_URL is not set");
  // Prisma validates directUrl only for migrations, but the schema reads the env var; keep it defined at runtime.
  process.env.TULSI_DIRECT_URL ??= process.env.TULSI_DATABASE_URL;
  const client = globalForTulsi.tulsiPrisma ?? new PrismaClient();
  if (process.env.NODE_ENV !== "production") globalForTulsi.tulsiPrisma = client;
  return client;
}
