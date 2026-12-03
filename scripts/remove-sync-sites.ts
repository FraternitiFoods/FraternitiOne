/**
 * One-off clean-slate cleanup: removes every site that came from the (now
 * removed) Google Sheet sync, so the website starts with only
 * website-created sites.
 *
 *   - DashboardSite rows with origin = SHEET (active or archived), and
 *   - Site rows (the shared Site Tracker / Site BOQ / Operations BOQ table)
 *     whose sourceKey does NOT start with "WEB-" — website-created sites
 *     (dashboard "New site", Site BOQ "Add site", LOI conversion) always get a
 *     `WEB-` key, so anything else predates the website.
 *
 * Deleting a Site cascades to its Site BOQ quantities (SiteItem), Site Tracker
 * steps + evidence rows, and Operations BOQ rows. Deleting a DashboardSite
 * cascades to its steps and franchisee assignment; a StoreOnboarding that
 * pointed at it just loses the link (SetNull). Purchase Orders are `Restrict`
 * on Site, so they are deleted FIRST (their lines cascade) — only when
 * `--delete-pos` is passed. Items, vendors, categories and rates are NOT touched.
 *
 * Safety:
 *   - Never reads .env. The target DB must be passed explicitly in
 *     TARGET_DATABASE_URL (use the pooled or direct URL of the DB you mean).
 *   - Dry-run by default: prints exactly what would be deleted, changes nothing.
 *   - To delete: --execute --confirm-host <host printed by the dry-run>
 *     (+ --delete-pos if any site has purchase orders).
 *   - One transaction per site, so a failure leaves already-processed sites
 *     fully removed and the rest untouched; re-running is safe (idempotent).
 *   - One AuditEvent per removed site (source "script:remove-sync-sites")
 *     records what was deleted, incl. PO numbers.
 *   - Tracker evidence files in B2 are deleted after commit only if all four
 *     B2_* env vars are set; otherwise they are listed as orphaned (harmless).
 *
 * Usage (bash):
 *   TARGET_DATABASE_URL='postgresql://…' npx tsx scripts/remove-sync-sites.ts
 *   TARGET_DATABASE_URL='…' npx tsx scripts/remove-sync-sites.ts --execute --delete-pos --confirm-host <host>
 */
import { PrismaClient } from "@prisma/client";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const deletePos = args.includes("--delete-pos");
const confirmIdx = args.indexOf("--confirm-host");
const confirmHost = confirmIdx >= 0 ? args[confirmIdx + 1] : undefined;

const url = process.env.TARGET_DATABASE_URL;
if (!url) {
  console.error("TARGET_DATABASE_URL is required (this script deliberately does not read .env).");
  process.exit(1);
}
const host = new URL(url).host;

const db = new PrismaClient({ datasources: { db: { url } } });

type SitePlan = {
  sharedSiteId: string | null;
  dashboardSiteId: string | null;
  name: string;
  dashboardSteps: number;
  trackerSteps: number;
  evidenceKeys: string[];
  siteBoqItems: number;
  opsBoqRows: number;
  purchaseOrders: { id: string; poNumber: string; total: string }[];
  assignedFranchisee: boolean;
  linkedOnboardings: number;
};

async function buildPlan(): Promise<SitePlan[]> {
  const dashboardSites = await db.dashboardSite.findMany({ where: { origin: "SHEET" }, select: { id: true, name: true } });
  const sharedSites = await db.site.findMany({ where: { NOT: { sourceKey: { startsWith: "WEB-" } } }, select: { id: true, name: true } });

  // Pair by exact name; a name that exists on only one side is still its own entry.
  const byName = new Map<string, { dashboardSiteId: string | null; sharedSiteId: string | null }>();
  for (const d of dashboardSites) byName.set(d.name, { dashboardSiteId: d.id, sharedSiteId: null });
  for (const s of sharedSites) {
    const entry = byName.get(s.name) ?? { dashboardSiteId: null, sharedSiteId: null };
    entry.sharedSiteId = s.id;
    byName.set(s.name, entry);
  }

  const plans: SitePlan[] = [];
  for (const [name, ids] of [...byName.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const { dashboardSiteId, sharedSiteId } = ids;
    const [dashboardSteps, trackerSteps, evidence, siteBoqItems, opsBoqRows, pos, assignment, onboardings] = await Promise.all([
      dashboardSiteId ? db.dashboardStep.count({ where: { siteId: dashboardSiteId } }) : 0,
      sharedSiteId ? db.trackerSiteStep.count({ where: { siteId: sharedSiteId } }) : 0,
      sharedSiteId
        ? db.trackerEvidence.findMany({ where: { siteStep: { siteId: sharedSiteId } }, select: { storageKey: true } })
        : [],
      sharedSiteId ? db.siteItem.count({ where: { siteId: sharedSiteId } }) : 0,
      sharedSiteId ? db.opsBoqRow.count({ where: { siteId: sharedSiteId } }) : 0,
      sharedSiteId
        ? db.purchaseOrder.findMany({ where: { siteId: sharedSiteId }, select: { id: true, poNumber: true, total: true } })
        : [],
      dashboardSiteId ? db.dashboardSiteAssignment.count({ where: { siteId: dashboardSiteId } }) : 0,
      dashboardSiteId ? db.storeOnboarding.count({ where: { dashboardSiteId } }) : 0,
    ]);
    plans.push({
      sharedSiteId,
      dashboardSiteId,
      name,
      dashboardSteps,
      trackerSteps,
      evidenceKeys: evidence.map((e) => e.storageKey),
      siteBoqItems,
      opsBoqRows,
      purchaseOrders: pos.map((p) => ({ id: p.id, poNumber: p.poNumber, total: p.total.toString() })),
      assignedFranchisee: assignment > 0,
      linkedOnboardings: onboardings,
    });
  }
  return plans;
}

function printPlan(plans: SitePlan[]) {
  console.log(`\nTarget DB host: ${host}`);
  console.log(`Sites to remove: ${plans.length}\n`);
  for (const p of plans) {
    console.log(
      `- ${p.name}  [dashboard:${p.dashboardSiteId ? "yes" : "no"} shared:${p.sharedSiteId ? "yes" : "no"}]  ` +
        `dashboardSteps=${p.dashboardSteps} trackerSteps=${p.trackerSteps} evidenceFiles=${p.evidenceKeys.length} ` +
        `siteBoqItems=${p.siteBoqItems} opsBoqRows=${p.opsBoqRows} POs=${p.purchaseOrders.length}` +
        (p.assignedFranchisee ? " franchiseeAssigned" : "") +
        (p.linkedOnboardings ? ` onboardingsLinked=${p.linkedOnboardings}` : "")
    );
    for (const po of p.purchaseOrders) console.log(`    PO ${po.poNumber}  total ${po.total}`);
  }
  const poTotal = plans.reduce((n, p) => n + p.purchaseOrders.length, 0);
  console.log(`\nTotals: ${plans.length} sites, ${poTotal} purchase orders, ${plans.reduce((n, p) => n + p.evidenceKeys.length, 0)} evidence files.`);
}

async function deleteEvidenceFiles(keys: string[]) {
  const { B2_ENDPOINT, B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET_NAME } = process.env;
  if (keys.length === 0) return;
  if (!B2_ENDPOINT || !B2_KEY_ID || !B2_APPLICATION_KEY || !B2_BUCKET_NAME) {
    console.log(`  (B2_* env not set — ${keys.length} evidence file(s) left in storage, now orphaned but harmless)`);
    return;
  }
  const client = new S3Client({
    region: "auto",
    endpoint: B2_ENDPOINT.startsWith("http") ? B2_ENDPOINT : `https://${B2_ENDPOINT}`,
    credentials: { accessKeyId: B2_KEY_ID, secretAccessKey: B2_APPLICATION_KEY },
  });
  for (const key of keys) {
    await client.send(new DeleteObjectCommand({ Bucket: B2_BUCKET_NAME, Key: key })).catch((err) => {
      console.error("  failed to delete storage object (DB rows already removed):", key, err);
    });
  }
}

async function removeSite(p: SitePlan) {
  await db.$transaction(
    async (tx) => {
      if (p.sharedSiteId && p.purchaseOrders.length > 0) {
        await tx.purchaseOrder.deleteMany({ where: { siteId: p.sharedSiteId } }); // PoLine rows cascade
      }
      // deleteMany: already gone (re-run / concurrent) is a no-op, not a crash.
      if (p.dashboardSiteId) await tx.dashboardSite.deleteMany({ where: { id: p.dashboardSiteId, origin: "SHEET" } });
      if (p.sharedSiteId) await tx.site.deleteMany({ where: { id: p.sharedSiteId, NOT: { sourceKey: { startsWith: "WEB-" } } } });

      await tx.auditEvent.create({
        data: {
          actorId: null,
          actorEmail: "script@remove-sync-sites",
          actorName: "One-off cleanup script",
          actorRole: "ADMIN",
          entityType: p.dashboardSiteId ? "DashboardSite" : "Site",
          entityId: p.dashboardSiteId ?? p.sharedSiteId ?? p.name,
          action: "DELETE",
          oldValue: {
            name: p.name,
            sharedSiteId: p.sharedSiteId,
            removed: {
              dashboardSteps: p.dashboardSteps,
              trackerSteps: p.trackerSteps,
              trackerEvidenceFiles: p.evidenceKeys.length,
              siteBoqItems: p.siteBoqItems,
              opsBoqRows: p.opsBoqRows,
              purchaseOrders: p.purchaseOrders.map((po) => po.poNumber),
            },
          },
          reference: `Clean-slate removal of sync-origin site "${p.name}"`,
          source: "script:remove-sync-sites",
        },
      });
    },
    { timeout: 60_000, maxWait: 15_000 }
  );
  await deleteEvidenceFiles(p.evidenceKeys);
}

async function main() {
  const plans = await buildPlan();
  printPlan(plans);

  if (!execute) {
    console.log("\nDRY RUN — nothing was changed. To delete, re-run with: --execute --delete-pos --confirm-host " + host);
    return;
  }

  const poTotal = plans.reduce((n, p) => n + p.purchaseOrders.length, 0);
  if (confirmHost !== host) {
    console.error(`\nRefusing: --confirm-host must equal the target host exactly ("${host}").`);
    process.exit(1);
  }
  if (poTotal > 0 && !deletePos) {
    console.error(`\nRefusing: ${poTotal} purchase order(s) would be deleted. Re-run with --delete-pos to confirm that.`);
    process.exit(1);
  }

  console.log("\nExecuting…");
  for (const p of plans) {
    await removeSite(p);
    console.log(`  removed: ${p.name}`);
  }

  const [d, s, po] = await Promise.all([
    db.dashboardSite.count({ where: { origin: "SHEET" } }),
    db.site.count({ where: { NOT: { sourceKey: { startsWith: "WEB-" } } } }),
    db.purchaseOrder.count(),
  ]);
  console.log(`\nAfter: SHEET dashboard sites=${d}, non-WEB shared sites=${s}, purchase orders (all)=${po}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
