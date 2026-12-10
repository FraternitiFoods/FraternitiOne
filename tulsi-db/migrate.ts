// `pnpm tulsi:migrate` — applies tulsi-db/migrations to the Tulsi database only. Additive `migrate deploy`, never reset.
import { spawnSync } from "node:child_process";
import { loadTulsiEnv } from "./env";

loadTulsiEnv();
const r = spawnSync("npx", ["prisma", "migrate", "deploy", "--schema", "tulsi-db/schema.prisma"], {
  stdio: "inherit",
  shell: true,
  env: process.env,
});
process.exit(r.status ?? 1);
