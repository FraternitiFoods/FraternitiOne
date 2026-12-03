import "dotenv/config";
import { createThrowawayAdmin, deleteThrowawayAdmin, THROWAWAY_ADMIN_PASSWORD } from "./lib/throwaway-admin";
import { seedBoqFixture, removeBoqFixture, countBoqFixtureLeftovers, readSetting, restoreSetting } from "./lib/boq-fixture";
import { chromium, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hashToken, newRawToken } from "../src/lib/track-token-core";

/**
 * RM seed blueprint, Phase 4 "Phoenix test". Run with
 * `npx tsx scripts/tmp-e2e-rm-seed.ts` against a running `pnpm dev`.
 *
 *   1. Admin creates "TULSI Phoenix" through the Sites page -> Outlet ID TULSI-PHOENIX.
 *   2. Items & Qty for Phoenix lists the full shared catalog with blank qty; entering a qty autosaves and
 *      (per-site Final Vendor) copies the item's default vendor onto Phoenix.
 *   3. Overview shows a Phoenix row; a PO is created (FF/PO/<fy>/<NNNN>) and its PDF downloads.
 *   4. No-login form: a valid token records a dispatch; an expired token and a junk token are rejected.
 *   5. Email mode stays LOG_ONLY: mailing the PO only writes a NotificationLog row.
 *
 * Uses the throwaway Site BOQ fixture for the catalog (so it never depends on real items). Everything it
 * makes - Phoenix, its qty, POs, tokens, dispatches, audit rows, notification logs, the throwaway admin - is
 * removed in `finally`; touched settings (mode, emailMode, PO floor, id counters) are restored. Refuses to
 * run if a real site called "TULSI Phoenix" already exists.
 */

const db = new PrismaClient();
const BASE = "http://localhost:3000";
const ADMIN_EMAIL = "tmp-e2e-rmseed-admin@example.com";
const PHOENIX = "TULSI Phoenix";
const TOUCHED_SETTINGS = ["mode", "emailMode", "poSerialFloor", "idCounters", "poNumberPrefix", "companyName", "signatoryName"] as const;

let failures = 0;
function check(label: string, cond: boolean) {
  console.log(cond ? "OK  " : "FAIL", "-", label);
  if (!cond) failures++;
}

async function login(page: Page) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/email/i).fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(THROWAWAY_ADMIN_PASSWORD);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60000, waitUntil: "commit" });
  await page.waitForLoadState("networkidle");
}

async function setSetting(key: string, value: unknown) {
  const v = value as never;
  await db.appSetting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
}

async function cleanupPhoenix() {
  const sites = await db.site.findMany({ where: { name: PHOENIX }, select: { id: true } });
  const siteIds = sites.map((s) => s.id);
  const pos = await db.purchaseOrder.findMany({ where: { siteId: { in: siteIds } }, select: { id: true } });
  const siteItems = await db.siteItem.findMany({ where: { siteId: { in: siteIds } }, select: { id: true } });
  await db.purchaseOrder.deleteMany({ where: { siteId: { in: siteIds } } }); // lines, dispatches, receivings, tokens cascade
  await db.auditEvent.deleteMany({ where: { entityId: { in: [...siteIds, ...pos.map((p) => p.id), ...siteItems.map((s) => s.id)] } } });
  await db.site.deleteMany({ where: { id: { in: siteIds } } }); // siteItems + ops BOQ rows cascade
}

async function main() {
  if (await db.site.findUnique({ where: { name: PHOENIX } })) {
    throw new Error(`A site named "${PHOENIX}" already exists - refusing to run (this script deletes it at the end).`);
  }
  const original = new Map<string, Awaited<ReturnType<typeof readSetting>>>();
  for (const key of TOUCHED_SETTINGS) original.set(key, await readSetting(db, key));
  const notificationsBefore = await db.notificationLog.count();

  let browserRef: Browser | null = null;
  try {
    await createThrowawayAdmin(db, ADMIN_EMAIL);
    await seedBoqFixture(db);
    await setSetting("mode", "WEBSITE_LIVE");
    await setSetting("emailMode", "LOG_ONLY");
    await setSetting("poNumberPrefix", "FF/PO");
    await setSetting("companyName", "TMP E2E Company");
    await setSetting("signatoryName", "TMP Signatory");

    const kitchen = await db.category.findUnique({ where: { name: "Kitchen Smallware" } });
    const gnPan = await db.item.findUnique({ where: { sourceKey: "ITM-FIX-001" }, include: { finalVendor: true } });
    if (!kitchen || !gnPan?.finalVendor) throw new Error("Fixture catalog missing - check scripts/lib/boq-fixture.ts.");
    const catalogCount = await db.item.count({ where: { categoryId: kitchen.id, isActive: true } });

    const browser: Browser = await chromium.launch();
    browserRef = browser;
    const page = await browser.newPage();
    await login(page);

    // 1. create Phoenix through the website
    await page.goto(`${BASE}/site-boq/sites`);
    await page.getByRole("button", { name: "Add site" }).click();
    await page.getByLabel("Name", { exact: true }).fill(PHOENIX);
    await page.getByRole("button", { name: "Create site" }).click();
    await page.getByText(PHOENIX).first().waitFor({ timeout: 30000 });
    const phoenix = await db.site.findUnique({ where: { name: PHOENIX } });
    check("Phoenix was created", !!phoenix);
    if (!phoenix) throw new Error("Phoenix missing");
    check("Outlet ID is TULSI-PHOENIX (brand + location in full)", phoenix.outletId === "TULSI-PHOENIX");
    check("brand/location stored", phoenix.brand === "TULSI" && phoenix.location === "PHOENIX");
    check("Phoenix starts with NO qty rows (sparse)", (await db.siteItem.count({ where: { siteId: phoenix.id } })) === 0);

    // 2. full catalog, blank qty; enter a qty
    await page.goto(`${BASE}/site-boq/items?site=${phoenix.id}&category=${kitchen.id}`);
    await page.locator("tbody tr").first().waitFor({ timeout: 30000 });
    const rowCount = await page.locator("tbody tr").count();
    check(`Phoenix sees the full shared catalog (${catalogCount} items in the category)`, rowCount >= catalogCount);
    const gnRow = page.locator("tr", { hasText: gnPan.name });
    const qtyInput = gnRow.getByLabel("Qty");
    check("GN Pan qty is blank (0) for the new site", (await qtyInput.inputValue()) === "0");
    await qtyInput.fill("7");
    await qtyInput.blur();
    await page.waitForTimeout(2500);
    const si = await db.siteItem.findUnique({ where: { siteId_itemId: { siteId: phoenix.id, itemId: gnPan.id } } });
    check("qty autosaved (7)", Number(si?.qty) === 7);
    check("per-site vendor was copied from the item default on first qty", si?.vendorId === gnPan.finalVendorId);

    // 3. Overview row, PO, PDF
    await page.goto(`${BASE}/site-boq?q=Phoenix`);
    await page.getByRole("link", { name: PHOENIX }).first().waitFor({ timeout: 90000 }).catch(async () => {
      console.log("  (Overview body began:", (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300), ")");
    });
    check("Overview (dashboard) shows a Phoenix row", (await page.getByRole("link", { name: PHOENIX }).count()) > 0);

    await page.goto(`${BASE}/site-boq/purchase-orders/new?site=${phoenix.id}&category=${kitchen.id}&discountPercent=10`);
    await page.getByRole("button", { name: "Create PO(s)" }).click();
    await page.waitForURL((u) => u.pathname === "/site-boq/purchase-orders", { timeout: 30000 });
    const poId = (new URL(page.url()).searchParams.get("created") ?? "").split(",")[0];
    const po = poId ? await db.purchaseOrder.findUnique({ where: { id: poId } }) : null;
    check("PO created for Phoenix", !!po && po.siteId === phoenix.id);
    check("PO number is FF/PO/<yy-yy>/<NNNN>", /^FF\/PO\/\d{2}-\d{2}\/\d{4}$/.test(po?.poNumber ?? ""));
    check("10% discount stored and applied before GST", Number(po?.discountPercent) === 10 && Number(po?.discountAmount) > 0);
    const pdf = await page.context().request.get(`${BASE}/api/site-boq/purchase-orders/${poId}/pdf`);
    check("PO PDF downloads", pdf.status() === 200 && (await pdf.body()).subarray(0, 5).toString("ascii") === "%PDF-");

    // 4. no-login form
    if (po) {
      const raw = newRawToken();
      await db.poTrackToken.create({ data: { poId: po.id, kind: "DISPATCH", tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 86_400_000) } });
      const expiredRaw = newRawToken();
      await db.poTrackToken.create({ data: { poId: po.id, kind: "DISPATCH", tokenHash: hashToken(expiredRaw), expiresAt: new Date(Date.now() - 1000) } });

      const anon = await browser.newPage(); // no cookies = not logged in
      await anon.goto(`${BASE}/track/${raw}`);
      await anon.getByLabel("Dispatch date").fill("2026-12-20");
      await anon.getByLabel("Truck number").fill("MH01TMP1234");
      await anon.getByRole("button", { name: "Submit" }).click();
      await anon.getByText("Thank you").waitFor({ timeout: 30000 });
      check("a valid link records a dispatch without login", (await db.poDispatch.count({ where: { poId: po.id, submittedBy: "token" } })) === 1);
      const pageText = await anon.locator("body").innerText();
      check("the public form shows no rates or totals", !/rate|amount|total|gst/i.test(pageText.replace(/transport charges/gi, "")));

      await anon.goto(`${BASE}/track/${expiredRaw}`);
      check("an expired link is rejected", (await anon.locator("body").innerText()).includes("Link invalid or expired"));
      await anon.goto(`${BASE}/track/${"x".repeat(43)}`);
      check("a junk link is rejected", (await anon.locator("body").innerText()).includes("Link invalid or expired"));
      await anon.close();

      // 5. mail in LOG_ONLY: only a NotificationLog row
      await db.vendor.update({ where: { id: po.vendorId }, data: { email: "tmp-e2e-vendor@example.com" } });
      await page.goto(`${BASE}/site-boq/tracking/${po.id}`);
      await page.getByRole("button", { name: "Email PO to vendor" }).click();
      await page.getByText("LOG_ONLY").first().waitFor({ timeout: 30000 }).catch(() => {});
      const logged = await db.notificationLog.count({ where: { templateKey: "po-vendor", to: { contains: "tmp-e2e-vendor@example.com" } } });
      check("emailing the PO in LOG_ONLY mode logs it and sends nothing", logged === 1);
    }
    await page.close();
  } catch (e) {
    console.error("VERIFICATION STEP THREW:", e);
    failures++;
  } finally {
    await browserRef?.close();
    await db.notificationLog.deleteMany({ where: { to: { contains: "tmp-e2e-vendor@example.com" } } }).catch(() => {});
    await cleanupPhoenix().catch((e) => { console.error("Phoenix cleanup failed:", e); failures++; });
    await removeBoqFixture(db, { actorEmails: [ADMIN_EMAIL] }).catch((e) => { console.error("fixture cleanup failed:", e); failures++; });
    for (const key of TOUCHED_SETTINGS) {
      await restoreSetting(db, key, original.get(key)).catch((e) => { console.error(`restore ${key} failed:`, e); failures++; });
    }
    await deleteThrowawayAdmin(db, ADMIN_EMAIL).catch((e) => { console.error("admin cleanup failed:", e); failures++; });
    const left = {
      phoenixSites: await db.site.count({ where: { name: PHOENIX } }),
      tmpPoTokens: await db.poTrackToken.count({ where: { po: { createdBy: { email: ADMIN_EMAIL } } } }),
      notificationLogDelta: (await db.notificationLog.count()) - notificationsBefore,
      throwawayUsers: await db.user.count({ where: { email: ADMIN_EMAIL } }),
      ...(await countBoqFixtureLeftovers(db)),
    };
    console.log("Leftovers after cleanup:", JSON.stringify(left));
  }

  console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
