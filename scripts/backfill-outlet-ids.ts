import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { allocateOutletId } from "../src/lib/rm-ids";
import { splitOutlet } from "../src/lib/site-ids";

/**
 * One-off: give every site that has no Outlet ID yet one (BRAND-LOCATION, taken
 * from its name exactly like the sheet does). Existing IDs are never touched,
 * so it is safe to re-run.
 *
 *   npx tsx scripts/backfill-outlet-ids.ts                       dry run: lists what WOULD be set
 *   OUTLET_BACKFILL=1 npx tsx scripts/backfill-outlet-ids.ts --apply
 *
 * Uses whatever DATABASE_URL is in the environment; check the host it prints.
 */
const db = new PrismaClient();

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && process.env.OUTLET_BACKFILL !== "1") throw new Error("Refusing to write: set OUTLET_BACKFILL=1 together with --apply.");
  console.log(`Database host: ${new URL(process.env.DATABASE_URL!).host}`);

  const sites = await db.site.findMany({ where: { outletId: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } });
  console.log(`${sites.length} site(s) without an Outlet ID.`);
  for (const s of sites) {
    const { brand, location } = splitOutlet(s.name);
    if (!apply) {
      console.log(` - ${s.name}  ->  ${brand}-${location.replace(/ /g, "-")} (final ID may get -2/-3 on a clash)`);
      continue;
    }
    await db.$transaction(async (tx) => {
      const outletId = await allocateOutletId(tx, brand, location);
      await tx.site.update({ where: { id: s.id }, data: { brand, location, outletId } });
      console.log(` - ${s.name}  ->  ${outletId}`);
    });
  }
  if (!apply) console.log("\nDry run: nothing written. Re-run with OUTLET_BACKFILL=1 and --apply.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
