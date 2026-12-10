// Shared by tulsi:migrate and tulsi:seed. Loads the repo's local env files (Next precedence: .env.local, then .env)
// and refuses to continue unless TULSI_DATABASE_URL is a different database from the existing Fraterniti One one.
import { config } from "dotenv";
import { join } from "node:path";

export function loadTulsiEnv(): { url: string; directUrl: string } {
  const root = join(__dirname, "..");
  config({ path: join(root, ".env.local"), quiet: true });
  config({ path: join(root, ".env"), quiet: true });

  const url = process.env.TULSI_DATABASE_URL?.trim();
  if (!url) throw new Error("TULSI_DATABASE_URL is not set. Aborting.");
  const directUrl = process.env.TULSI_DIRECT_URL?.trim() || url;

  const target = hostAndDb(url);
  const directTarget = hostAndDb(directUrl);
  for (const name of ["DATABASE_URL", "DIRECT_URL", "SHADOW_DATABASE_URL"]) {
    const other = process.env[name];
    if (!other) continue;
    const o = hostAndDb(other);
    // Pooled and direct Neon hosts differ only by "-pooler"; normalise so they compare equal.
    for (const t of [target, directTarget]) {
      if (normaliseHost(t.host) === normaliseHost(o.host) && t.db === o.db) {
        throw new Error(`TULSI database points at the same host/database as ${name}. Aborting.`);
      }
    }
  }
  process.env.TULSI_DIRECT_URL = directUrl;
  console.log(`Tulsi DB host: ${target.host}`); // host only, never the full string
  return { url, directUrl };
}

function hostAndDb(conn: string): { host: string; db: string } {
  const u = new URL(conn);
  return { host: u.hostname.toLowerCase(), db: u.pathname.replace(/^\//, "") };
}

function normaliseHost(host: string): string {
  return host.replace("-pooler", "");
}
