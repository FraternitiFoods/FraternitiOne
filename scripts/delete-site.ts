/**
 * delete-site.ts — delete ONE Site by exact name; the shared catalog ("blueprint") is left untouched.
 *
 * Deleting a Site cascades only to its own rows (SiteItem = per-site qty/remark/vendor/tracking, OpsBoqRow,
 * TrackerSiteStep). Categories, Items, ItemPhotos, Vendors, VendorRates and CategoryVendors are NOT children of a
 * Site and stay. A Site with Purchase Orders is refused (the DB relation is Restrict; delete the POs deliberately first).
 *
 * Dry run by default. Against production run it through the wrapper (the owner must OK it in the current chat):
 *   npx tsx scripts/prod-db.ts run --owner-ok -- npx tsx scripts/delete-site.ts --name "Mumbai"            (dry run)
 *   npx tsx scripts/prod-db.ts run --owner-ok -- npx tsx scripts/delete-site.ts --name "Mumbai" --apply
 */
import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";

config({ path: ".env.local" });
config();

const db = new PrismaClient();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function catalogCounts() {
  const [categories, items, photos, vendors, rates, links] = await Promise.all([
    db.category.count(),
    db.item.count(),
    db.itemPhoto.count(),
    db.vendor.count(),
    db.vendorRate.count(),
    db.categoryVendor.count(),
  ]);
  return { categories, items, photos, vendors, rates, categoryVendorLinks: links };
}

async function main() {
  const name = arg("--name")?.trim();
  const apply = process.argv.includes("--apply");
  if (!name) throw new Error('Usage: delete-site.ts --name "<exact site name>" [--apply]');

  const host = (process.env.DATABASE_URL ?? "").match(/@([^/:?]+)/)?.[1] ?? "unknown";
  console.log(`Mode: ${apply ? "APPLY (deletes)" : "DRY RUN (deletes nothing)"}   Database host: ${host}`);

  const sites = await db.site.findMany({ where: { name }, select: { id: true, name: true, outletId: true } });
  if (sites.length !== 1) throw new Error(`Expected exactly one site named "${name}", found ${sites.length}.`);
  const site = sites[0];

  const [siteItems, opsRows, trackerSteps, purchaseOrders] = await Promise.all([
    db.siteItem.count({ where: { siteId: site.id } }),
    db.opsBoqRow.count({ where: { siteId: site.id } }),
    db.trackerSiteStep.count({ where: { siteId: site.id } }),
    db.purchaseOrder.count({ where: { siteId: site.id } }),
  ]);
  console.log(`Site "${site.name}" (${site.outletId ?? "no outlet id"}) would remove: siteItems=${siteItems}, opsBoqRows=${opsRows}, trackerSiteSteps=${trackerSteps}`);
  if (purchaseOrders > 0) throw new Error(`Refusing: the site has ${purchaseOrders} purchase order(s).`);

  const before = await catalogCounts();
  console.log("Catalog before:", JSON.stringify(before));
  if (!apply) {
    console.log("Dry run only. Re-run with --apply to delete.");
    return;
  }

  await db.site.delete({ where: { id: site.id } });
  const after = await catalogCounts();
  console.log("Catalog after: ", JSON.stringify(after));
  const same = JSON.stringify(before) === JSON.stringify(after);
  console.log(same ? "Deleted. Catalog unchanged." : "Deleted, but the catalog counts CHANGED - check immediately!");
  if (!same) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.race([db.$disconnect(), new Promise((r) => setTimeout(r, 5000))]);
    process.exit(process.exitCode ?? 0);
  });
