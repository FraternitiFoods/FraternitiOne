/**
 * prod-db.ts — one-stop, secret-safe access to the PRODUCTION database (fraterniti.one).
 *
 * Why: the prod connection string used to be copied by hand from the Neon console into every terminal/chat.
 * This script asks the Neon API (key `NEON_API_KEY` in the git-ignored `.env`) for the prod branch's connection
 * URI at run time and hands it to a CHILD process through environment variables only. The URL is never printed,
 * never written to a file, never stored. Only the host is shown.
 *
 * Usage (from the repo root):
 *   npx tsx scripts/prod-db.ts info                          prod project/branch/host (read-only, no DB connection)
 *   npx tsx scripts/prod-db.ts status                        `prisma migrate status` against prod (read-only)
 *   npx tsx scripts/prod-db.ts sql "SELECT ..."              ONE read-only SELECT against prod
 *   npx tsx scripts/prod-db.ts run --owner-ok [--direct] -- <command>   run any command with prod DATABASE_URL/DIRECT_URL set
 *       (--direct: DATABASE_URL = unpooled too; use for long bulk imports)
 *       e.g. run --owner-ok -- npx prisma migrate deploy
 *            run --owner-ok -- npx tsx scripts/import-rm-seed.ts --last-po "FF/PO/26-27/0027"
 *
 * Guardrails:
 *   - The project is resolved by NAME (PROD_PROJECT_NAME). The old / preview hosts are hard-blocked.
 *   - `run` refuses without `--owner-ok`. Claude must pass that flag only after the owner said yes in the CURRENT
 *     chat for that specific action (see CLAUDE.md "Production database"). `info`, `status`, `sql` are read-only.
 *   - `sql` accepts a single SELECT/WITH statement only.
 */
import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";

config({ path: ".env.local" });
config();

const PROD_PROJECT_NAME = "fraterniti-one-prod";
/** Hosts that must never be treated as prod (preview = fraterniti-one-dev, plus the abandoned older projects). */
const BLOCKED_HOST_PREFIXES = ["ep-lucky-wind", "ep-soft-surf", "ep-dark-resonance", "ep-sparkling-violet", "ep-shiny-sea"];
const API = "https://console.neon.tech/api/v2";

type Json = Record<string, unknown>;

async function neon(path: string): Promise<Json> {
  const key = process.env.NEON_API_KEY?.trim();
  if (!key) throw new Error("NEON_API_KEY is missing in .env (git-ignored). Add it, then retry.");
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) throw new Error(`Neon API ${path} failed (${res.status}): ${String(json.message ?? "")}`);
  return json;
}

type ProdTarget = { project: string; branch: string; host: string; directUrl: string; pooledUrl: string; endpointState: string };

async function resolveProd(): Promise<ProdTarget> {
  const projects = ((await neon("/projects?limit=100")).projects ?? []) as Array<{ id: string; name: string }>;
  const matches = projects.filter((p) => p.name === PROD_PROJECT_NAME);
  if (matches.length !== 1) throw new Error(`Expected exactly one Neon project named "${PROD_PROJECT_NAME}", found ${matches.length}.`);
  const project = matches[0];

  const branches = ((await neon(`/projects/${project.id}/branches`)).branches ?? []) as Array<{ id: string; name: string; primary?: boolean; default?: boolean }>;
  const branch = branches.find((b) => b.primary || b.default);
  if (!branch) throw new Error("Prod project has no primary branch.");

  const endpoints = ((await neon(`/projects/${project.id}/endpoints`)).endpoints ?? []) as Array<{ branch_id: string; host: string; type: string; current_state: string }>;
  const ep = endpoints.find((e) => e.branch_id === branch.id && e.type === "read_write");
  if (!ep) throw new Error("Prod branch has no read-write endpoint.");
  if (BLOCKED_HOST_PREFIXES.some((p) => ep.host.startsWith(p))) throw new Error(`Refusing: host ${ep.host} is on the not-prod list.`);

  const dbs = ((await neon(`/projects/${project.id}/branches/${branch.id}/databases`)).databases ?? []) as Array<{ name: string; owner_name: string }>;
  const database = dbs.find((d) => d.name !== "postgres") ?? dbs[0];
  if (!database) throw new Error("Prod branch has no database.");

  const q = (pooled: boolean) => `?branch_id=${branch.id}&database_name=${encodeURIComponent(database.name)}&role_name=${encodeURIComponent(database.owner_name)}&pooled=${pooled}`;
  const directUrl = String((await neon(`/projects/${project.id}/connection_uri${q(false)}`)).uri ?? "");
  const pooledUrl = String((await neon(`/projects/${project.id}/connection_uri${q(true)}`)).uri ?? "");
  if (!directUrl.startsWith("postgres") || !pooledUrl.startsWith("postgres")) throw new Error("Neon API did not return a connection URI.");

  return { project: project.name, branch: branch.name, host: ep.host, directUrl, pooledUrl, endpointState: ep.current_state };
}

function describe(t: ProdTarget): string {
  return `PROD  project=${t.project}  branch=${t.branch}  host=${t.host}  endpoint=${t.endpointState}`;
}

function childEnv(t: ProdTarget, direct: boolean): NodeJS.ProcessEnv {
  // `direct`: DATABASE_URL also uses the unpooled connection (long bulk imports can get dropped by the pgbouncer pooler).
  return { ...process.env, DATABASE_URL: direct ? t.directUrl : t.pooledUrl, DIRECT_URL: t.directUrl };
}

function runChild(t: ProdTarget, argv: string[], direct = false): number {
  const [cmd, ...args] = argv;
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: true, env: childEnv(t, direct) });
  return r.status ?? 1;
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (!mode || !["info", "status", "sql", "run"].includes(mode)) {
    console.log("Usage: npx tsx scripts/prod-db.ts <info | status | sql \"SELECT ...\" | run --owner-ok -- <command>>");
    process.exit(2);
  }
  const target = await resolveProd();
  console.log(describe(target));

  if (mode === "info") return;

  if (mode === "status") {
    process.exit(runChild(target, ["npx", "prisma", "migrate", "status"]));
  }

  if (mode === "sql") {
    const stmt = (rest[0] ?? "").trim().replace(/;+\s*$/, "");
    if (!/^(select|with)\b/i.test(stmt) || stmt.includes(";") || /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy)\b/i.test(stmt)) {
      throw new Error("`sql` only accepts a single read-only SELECT/WITH statement.");
    }
    const db = new PrismaClient({ datasourceUrl: target.pooledUrl });
    try {
      const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(stmt);
      console.log(JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 2));
    } finally {
      await db.$disconnect();
    }
    return;
  }

  // mode === "run"
  const sep = rest.indexOf("--");
  const flags = sep === -1 ? rest : rest.slice(0, sep);
  const cmd = sep === -1 ? [] : rest.slice(sep + 1);
  if (!flags.includes("--owner-ok")) throw new Error("`run` needs --owner-ok (the owner must have approved this exact action in the current chat).");
  if (cmd.length === 0) throw new Error("Nothing to run: add `-- <command>` after the flags.");
  process.exit(runChild(target, cmd, flags.includes("--direct")));
}

main().catch((e) => {
  console.error(`prod-db: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
