import { config } from "dotenv";
config({ path: ".env.local" });
config();
import { PrismaClient, type Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ensureOpsBoqRows } from "../src/lib/ops-boq-ensure";
import { uploadItemPhoto, cloudinaryConfig } from "../src/lib/cloudinary";
import { amountOf, effectiveVendorId, finalRateOf } from "../src/lib/boq-calc";
import {
  buildOutletId,
  formatCategoryVendorCode,
  formatVendorCode,
  makeCategoryCode,
  parseCategoryVendorCode,
  parseVendorCodeNumber,
  splitOutlet,
  vKey,
} from "../src/lib/site-ids";

/**
 * ONE-TIME import of the RM sheet copy (exported by
 * rm-sheet-script-export/export_rm_seed.gs into rm_seed/) into the website.
 * Idempotent: running it twice creates nothing the second time.
 *
 *   npx tsx scripts/import-rm-seed.ts                         dry run: parses everything, checks, prints the plan. Writes NOTHING.
 *   RM_IMPORT=1 npx tsx scripts/import-rm-seed.ts --apply     writes to the DB in DATABASE_URL
 *
 * Options:
 *   --dir <folder>        export folder (default rm_seed)
 *   --site "<name>"       the site whose qty/remark/vendor/tracking is imported (default: the one Sites-tab row containing "mumbai")
 *   --last-po "FF/PO/26-27/0123"   the HUMAN-CONFIRMED last PO number used in the sheet; the website continues after it
 *   --skip-photos         don't upload photos (data only)
 *
 * Loads: categories (+3-letter codes), vendors (+V### / CAT-NN codes, taken from the
 * sheet's ID Master when present so IDs never change), items (shared catalog, sheet
 * row order, notes, default vendor), vendor rates (one per item+vendor), the chosen
 * site (outlet id, per-site vendor, qty, remark/size, tracking), item photos
 * (Cloudinary, hash-skipped). Other sites' qty stays in the export files only.
 * Prints a rupee comparison of the site's category totals vs the sheet's Dashboard.
 *
 * Safety: --apply needs RM_IMPORT=1; prints the DB host (never the URL); never reads production
 * settings; photos need CLOUDINARY_* in .env.local (never printed).
 */

// ---------------------------------------------------------------------------
// export file shapes (written by export_rm_seed.gs)
// ---------------------------------------------------------------------------
type Cell = string | number | null;
type Matrix = Cell[][];
type Rate = number | string | null;
type ExportItem = {
  row: number;
  sno: Cell;
  name: string;
  notes: string;
  rates: Record<string, Rate>;
  defaultVendor: string | null;
  visibleVendorSelectedSite: string | null;
  totalQty: Cell;
  totalCost: Cell;
};
type ExportTab = { tab: string; category: string; vendors: string[]; items: ExportItem[]; layout: { finalVendorBlockCol: number | null } };
type ExportSite = {
  slot: number;
  name: string;
  qty: Record<string, Cell>;
  remark: Record<string, Cell>;
  vendor: Record<string, string>;
  tracking: Record<string, Record<string, Cell>>;
};
type ExportSites = { tab: string; sites: ExportSite[] };
type ExportPhotos = { photos: Record<string, { file: string | null; md5?: string; contentType?: string; url?: string }>; failed: Record<string, string> };
type Manifest = { lastPo?: { latestFinancialYear?: string | null; lastPoNumberByMax?: string | null } | null; idCounters?: Record<string, string> };

const JUNK_VENDOR = new Set(["automation", "new", "new vendor", "original list"]);

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
const db = new PrismaClient();
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const opt = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

function clean(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}
function readJson<T>(dir: string, file: string): T | null {
  const p = path.join(dir, file);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf-8").replace(/^﻿/, "")) as T;
}
function cvKey(category: string, vendor: string): string {
  return `${vKey(category)}|${vKey(vendor)}`;
}
function money(n: number): string {
  return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type Stats = { created: Record<string, number>; updated: Record<string, number>; warnings: string[] };
const stats: Stats = { created: {}, updated: {}, warnings: [] };
const bump = (bucket: "created" | "updated", key: string, n = 1) => {
  stats[bucket][key] = (stats[bucket][key] ?? 0) + n;
};
const warn = (msg: string) => {
  stats.warnings.push(msg);
  console.warn(`  WARN: ${msg}`);
};

// ---------------------------------------------------------------------------
// ID Master / Sites / Dashboard readers
// ---------------------------------------------------------------------------
function block(values: Matrix, firstCol: number, width: number, fromRow = 4): Cell[][] {
  return values
    .slice(fromRow - 1)
    .map((r) => Array.from({ length: width }, (_, i) => r[firstCol - 1 + i] ?? null))
    .filter((r) => clean(r[0]) || clean(r[1]));
}

type IdMaster = {
  outlets: Map<string, { id: string; brand: string; location: string }>; // key: sKey (lower, collapsed spaces)
  categories: Map<string, string>; // vKey(category) -> code
  vendors: Map<string, string>; // vKey(vendor) -> V###
  categoryVendors: Map<string, string>; // cvKey -> CAT-NN
};

function readIdMaster(values: Matrix | null): IdMaster {
  const out: IdMaster = { outlets: new Map(), categories: new Map(), vendors: new Map(), categoryVendors: new Map() };
  if (!values) return out;
  for (const r of block(values, 1, 5)) {
    const id = clean(r[0]).toUpperCase();
    if (id && clean(r[1])) out.outlets.set(clean(r[1]).toLowerCase(), { id, brand: clean(r[2]), location: clean(r[3]) });
  }
  for (const r of block(values, 7, 3)) {
    const code = clean(r[0]).toUpperCase();
    if (code && clean(r[1])) out.categories.set(vKey(clean(r[1])), code);
  }
  for (const r of block(values, 11, 5)) {
    const id = clean(r[0]).toUpperCase();
    if (id && clean(r[1])) out.vendors.set(vKey(clean(r[1])), id);
  }
  for (const r of block(values, 17, 6)) {
    const code = clean(r[0]).toUpperCase();
    if (code && clean(r[1]) && clean(r[2])) out.categoryVendors.set(cvKey(clean(r[1]), clean(r[2])), code);
  }
  return out;
}

type SheetSite = { name: string; shortCode: string | null; note: string | null; openingDate: Date | null };
function readSitesTab(values: Matrix | null): SheetSite[] {
  if (!values) return [];
  const h = values.findIndex((r) => r.some((c) => clean(c).toLowerCase() === "site name"));
  if (h < 0) return [];
  const header = values[h].map((c) => clean(c).toLowerCase());
  const col = (re: RegExp) => header.findIndex((c) => re.test(c));
  const nameC = col(/^site name$/), codeC = col(/short code/), noteC = col(/^note/), dateC = col(/opening date/);
  const sites: SheetSite[] = [];
  for (const r of values.slice(h + 1)) {
    const name = clean(r[nameC]);
    if (!name) continue;
    const d = dateC >= 0 && clean(r[dateC]) ? new Date(`${clean(r[dateC]).slice(0, 10)}T00:00:00.000Z`) : null;
    sites.push({
      name,
      shortCode: codeC >= 0 ? clean(r[codeC]) || null : null,
      note: noteC >= 0 ? clean(r[noteC]) || null : null,
      openingDate: d && !Number.isNaN(d.getTime()) ? d : null,
    });
  }
  return sites;
}

/** category (vKey of header) -> rupee amount in the sheet Dashboard row of `siteName`. */
function readDashboardRow(values: Matrix | null, siteName: string): { byCategory: Map<string, number>; total: number | null } | null {
  if (!values) return null;
  const h = values.findIndex((r) => clean(r[0]).toLowerCase() === "site" || clean(r[0]).toLowerCase() === "site name");
  if (h < 0) return null;
  const header = values[h].map((c) => clean(c));
  const row = values.slice(h + 1).find((r) => clean(r[0]).toLowerCase() === siteName.toLowerCase());
  if (!row) return null;
  const byCategory = new Map<string, number>();
  let total: number | null = null;
  header.forEach((title, i) => {
    if (i === 0 || !title) return;
    const n = num(row[i]);
    if (n === null) return;
    if (/^(grand )?total/i.test(title)) total = n;
    else byCategory.set(vKey(title), n);
  });
  return { byCategory, total };
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main() {
  const apply = flag("--apply");
  if (apply && process.env.RM_IMPORT !== "1") throw new Error("Refusing to write: set RM_IMPORT=1 together with --apply.");
  const skipPhotos = flag("--skip-photos");

  let dir = opt("--dir") ?? "rm_seed";
  if (!existsSync(path.join(dir, "manifest.json")) && existsSync(path.join(dir, "rm_seed_export", "manifest.json"))) dir = path.join(dir, "rm_seed_export");
  if (!existsSync(path.join(dir, "manifest.json"))) throw new Error(`No manifest.json in "${dir}". Download the Drive folder rm_seed_export into rm_seed/ first.`);

  console.log(`Mode: ${apply ? "APPLY (writes)" : "DRY RUN (writes nothing)"}   Export folder: ${dir}`);
  console.log(`Database host: ${new URL(process.env.DATABASE_URL!).host}`);

  const manifest = readJson<Manifest>(dir, "manifest.json") ?? {};
  const idMaster = readIdMaster(readJson<{ values: Matrix }>(dir, "ID_Master.json")?.values ?? null);
  const sheetSites = readSitesTab(readJson<{ values: Matrix }>(dir, "Sites.json")?.values ?? null);
  console.log(`Sites tab: ${sheetSites.length} site(s). ID Master: ${idMaster.outlets.size} outlets, ${idMaster.categories.size} categories, ${idMaster.vendors.size} vendors, ${idMaster.categoryVendors.size} category-vendor codes.`);

  // ---- which site gets qty ----
  const wanted = opt("--site");
  const candidates = wanted ? sheetSites.filter((s) => s.name.toLowerCase() === wanted.toLowerCase()) : sheetSites.filter((s) => /mumbai/i.test(s.name));
  if (candidates.length !== 1) {
    throw new Error(`Expected exactly one site to seed (--site "<name>" or exactly one Sites row containing "mumbai"); found: ${candidates.map((c) => c.name).join(", ") || "none"}. Sites: ${sheetSites.map((s) => s.name).join(" | ")}`);
  }
  const seedSite = candidates[0];
  console.log(`Seeding qty for site: "${seedSite.name}"`);

  // ---- last PO number (human confirmed) ----
  const lastPoArg = opt("--last-po");
  let poFloor: { fy: string; serial: number } | null = null;
  if (lastPoArg) {
    const m = /^FF\/PO\/(\d{2}-\d{2})\/(\d+)$/.exec(lastPoArg.trim());
    if (!m) throw new Error('--last-po must look like "FF/PO/26-27/0123".');
    poFloor = { fy: m[1], serial: Number(m[2]) };
    console.log(`PO numbering will continue after ${lastPoArg} (human-confirmed).`);
  } else {
    warn(`--last-po not given. The sheet's last PO number per the export is "${manifest.lastPo?.lastPoNumberByMax ?? "unknown"}": confirm it with the sheet owner, then re-run with --last-po.`);
  }

  // ---- RM tabs ----
  const tabFiles = readdirSync(dir).filter((f) => /^RM_-_.+\.json$/.test(f) && !f.endsWith(".sites.json") && !f.endsWith(".photos.json"));
  const tabs: { tab: ExportTab; sites: ExportSites | null; photos: ExportPhotos | null }[] = [];
  for (const f of tabFiles.sort()) {
    const tab = readJson<ExportTab>(dir, f);
    if (!tab) continue;
    tabs.push({ tab, sites: readJson<ExportSites>(dir, f.replace(/\.json$/, ".sites.json")), photos: readJson<ExportPhotos>(dir, f.replace(/\.json$/, ".photos.json")) });
  }
  if (tabs.length === 0) throw new Error("No RM_-_*.json files found in the export folder.");
  console.log(`${tabs.length} category tab(s), ${tabs.reduce((n, t) => n + t.tab.items.length, 0)} item(s).`);

  if (!apply) return dryRunReport(tabs, seedSite, idMaster);

  if (!skipPhotos && !cloudinaryConfig()) throw new Error("Cloudinary env vars missing (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET in .env.local). Use --skip-photos to import data only.");

  // =========================================================================
  // 1. categories
  // =========================================================================
  console.log("\n[1/6] Categories");
  const existingCategories = await db.category.findMany();
  const usedCodes = new Set(existingCategories.map((c) => c.code).filter((c): c is string => !!c));
  const categoryByTab = new Map<string, { id: string; code: string; name: string }>();
  let nextSort = Math.max(0, ...existingCategories.map((c) => c.sortOrder)) + 1;
  for (const { tab } of tabs) {
    const key = vKey(tab.category);
    let cat = existingCategories.find((c) => vKey(c.name) === key || vKey(c.displayName) === key);
    const sheetCode = idMaster.categories.get(key);
    if (!cat) {
      const code = sheetCode && !usedCodes.has(sheetCode) ? sheetCode : makeCategoryCode(tab.category, usedCodes);
      usedCodes.add(code);
      cat = await db.category.create({ data: { name: tab.category, displayName: tab.category, group: guessGroup(tab.category), code, sortOrder: nextSort++ } });
      existingCategories.push(cat);
      bump("created", "categories");
    } else if (!cat.code) {
      const code = sheetCode && !usedCodes.has(sheetCode) ? sheetCode : makeCategoryCode(tab.category, usedCodes);
      usedCodes.add(code);
      cat = await db.category.update({ where: { id: cat.id }, data: { code } });
      bump("updated", "categories");
    }
    categoryByTab.set(tab.tab, { id: cat.id, code: cat.code!, name: cat.name });
  }

  // =========================================================================
  // 2. vendors (+ links + codes)
  // =========================================================================
  console.log("[2/6] Vendors");
  const vendorNames = new Map<string, string>(); // vKey -> display name
  for (const { tab } of tabs) {
    for (const v of tab.vendors) {
      const k = vKey(v);
      if (!k || JUNK_VENDOR.has(k) || /^vendor \d+$/.test(k)) continue;
      if (!vendorNames.has(k)) vendorNames.set(k, clean(v));
    }
    for (const it of tab.items) for (const d of [it.defaultVendor]) if (d && !vendorNames.has(vKey(d)) && !JUNK_VENDOR.has(vKey(d))) vendorNames.set(vKey(d), clean(d));
  }
  const existingVendors = await db.vendor.findMany();
  const vendorByKey = new Map<string, (typeof existingVendors)[number]>();
  for (const v of existingVendors) vendorByKey.set(vKey(v.name), v);
  const usedVendorNumbers = new Set(existingVendors.map((v) => parseVendorCodeNumber(v.code)).filter((n): n is number => n !== null));
  let nextVendorNo = Math.max(0, Number(manifest.idCounters?.ID_NEXT_VENDOR ?? 1) - 1, ...usedVendorNumbers, ...[...idMaster.vendors.values()].map((c) => parseVendorCodeNumber(c) ?? 0)) + 1;
  for (const [k, name] of vendorNames) {
    let v = vendorByKey.get(k);
    const sheetCode = idMaster.vendors.get(k);
    if (!v) {
      let code = sheetCode && !existingVendors.some((x) => x.code === sheetCode) ? sheetCode : null;
      if (!code) code = formatVendorCode(nextVendorNo++);
      v = await db.vendor.create({ data: { name, code } });
      existingVendors.push(v);
      vendorByKey.set(k, v);
      bump("created", "vendors");
    } else if (!v.code) {
      const code = sheetCode && !existingVendors.some((x) => x.code === sheetCode) ? sheetCode : formatVendorCode(nextVendorNo++);
      v = await db.vendor.update({ where: { id: v.id }, data: { code } });
      vendorByKey.set(k, v);
      bump("updated", "vendors");
    }
  }
  // category <-> vendor links with CAT-NN codes
  const cvRows = await db.categoryVendor.findMany();
  const cvExisting = new Map(cvRows.map((r) => [`${r.categoryId}|${r.vendorId}`, r]));
  const cvUsed = new Set(cvRows.map((r) => r.code).filter((c): c is string => !!c));
  const cvMax: Record<string, number> = {};
  for (const r of cvRows) {
    const p = parseCategoryVendorCode(r.code);
    if (p) cvMax[p[0]] = Math.max(cvMax[p[0]] ?? 0, p[1]);
  }
  try {
    const raw = manifest.idCounters?.ID_CV_COUNTERS;
    if (raw) for (const [c, n] of Object.entries(JSON.parse(raw) as Record<string, number>)) cvMax[c] = Math.max(cvMax[c] ?? 0, n);
  } catch {
    /* counters are optional */
  }
  // Reserve every code the sheet's ID Master already assigned, so a generated code (for a link the sheet has no code for)
  // can never collide with a sheet code that is used later in this run.
  const sheetReserved = new Set<string>(idMaster.categoryVendors.values());
  for (const code of sheetReserved) {
    const p = parseCategoryVendorCode(code);
    if (p) cvMax[p[0]] = Math.max(cvMax[p[0]] ?? 0, p[1]);
  }
  const linkVendor = async (tabName: string, vendorName: string) => {
    if (JUNK_VENDOR.has(vKey(vendorName)) || /^vendor \d+$/.test(vKey(vendorName))) return null;
    const cat = categoryByTab.get(tabName)!;
    const v = vendorByKey.get(vKey(vendorName));
    if (!v) return null;
    const key = `${cat.id}|${v.id}`;
    const existing = cvExisting.get(key);
    if (existing?.code) return v;
    const sheetCode = idMaster.categoryVendors.get(cvKey(tabNameToCategory(tabs, tabName), vendorName));
    let code = sheetCode && !cvUsed.has(sheetCode) ? sheetCode : null;
    while (!code) {
      const n = (cvMax[cat.code] ?? 0) + 1;
      cvMax[cat.code] = n;
      const candidate = formatCategoryVendorCode(cat.code, n);
      if (!cvUsed.has(candidate) && !sheetReserved.has(candidate)) code = candidate;
    }
    cvUsed.add(code);
    if (existing) {
      await db.categoryVendor.update({ where: { categoryId_vendorId: { categoryId: cat.id, vendorId: v.id } }, data: { code } });
      bump("updated", "categoryVendorLinks");
    } else {
      const created = await db.categoryVendor.create({ data: { categoryId: cat.id, vendorId: v.id, code } }).catch(async (e: unknown) => {
        const clash = await db.categoryVendor.findUnique({ where: { code }, include: { category: true, vendor: true } });
        throw new Error(`categoryVendor code ${code} for tab "${tabName}" / vendor "${vendorName}" clashes with existing ${clash?.category.name} / ${clash?.vendor.name} (sheetCode=${sheetCode ?? "none"}): ${String(e).split("\n").pop()}`);
      });
      cvExisting.set(key, created);
      bump("created", "categoryVendorLinks");
    }
    return v;
  };
  for (const { tab } of tabs) {
    const names = new Set<string>(tab.vendors.filter((n) => !JUNK_VENDOR.has(vKey(n))));
    for (const it of tab.items) if (it.defaultVendor) names.add(it.defaultVendor);
    for (const n of names) await linkVendor(tab.tab, n);
  }

  // =========================================================================
  // 3. site (outlet id)
  // =========================================================================
  console.log("[3/6] Site");
  const outletInfo = idMaster.outlets.get(seedSite.name.toLowerCase());
  const allSites = await db.site.findMany({ select: { id: true, name: true, outletId: true } });
  let site = await db.site.findUnique({ where: { name: seedSite.name } });
  if (!site) {
    const split = splitOutlet(seedSite.name);
    const brand = (outletInfo?.brand || split.brand).toUpperCase();
    const location = (outletInfo?.location || split.location).toUpperCase();
    const used = new Set(allSites.map((s) => s.outletId).filter((o): o is string => !!o));
    const outletId = outletInfo?.id && !used.has(outletInfo.id) ? outletInfo.id : buildOutletId(brand, location, used);
    site = await db.site.create({
      data: {
        sourceKey: `WEB-rm-seed-${outletId}`, // WEB- prefix: the clean-slate script never treats it as a sync-era site
        name: seedSite.name,
        shortCode: seedSite.shortCode,
        note: seedSite.note,
        openingDate: seedSite.openingDate,
        brand,
        location,
        outletId,
        usedInBoq: true,
      },
    });
    await ensureOpsBoqRows(db, site.id);
    bump("created", "sites");
  } else if (!site.outletId) {
    const split = splitOutlet(seedSite.name);
    const used = new Set(allSites.map((s) => s.outletId).filter((o): o is string => !!o));
    const outletId = outletInfo?.id && !used.has(outletInfo.id) ? outletInfo.id : buildOutletId(split.brand, split.location, used);
    site = await db.site.update({ where: { id: site.id }, data: { brand: split.brand, location: split.location, outletId, usedInBoq: true } });
    bump("updated", "sites");
  }
  console.log(`  site "${site.name}" -> outlet id ${site.outletId}`);

  // =========================================================================
  // 4. items, rates, site qty (per tab, bulk)
  // =========================================================================
  console.log("[4/6] Items, rates and site quantities");
  const itemIdByTabRow = new Map<string, string>(); // `${tab}|${row}` -> item id
  const photosToDo: { tab: string; row: number; itemId: string; file: string; md5?: string; contentType?: string; code: string }[] = [];

  for (const { tab, sites, photos } of tabs) {
    const cat = categoryByTab.get(tab.tab)!;
    const exItems = await db.item.findMany({ where: { categoryId: cat.id }, orderBy: { createdAt: "asc" } });
    const exByName = new Map<string, (typeof exItems)[number][]>();
    for (const it of exItems) {
      const k = vKey(it.name);
      exByName.set(k, [...(exByName.get(k) ?? []), it]);
    }
    const seenOcc = new Map<string, number>();
    const toCreate: Prisma.ItemCreateManyInput[] = [];
    const planned: { row: number; existing: (typeof exItems)[number] | null; key: string; data: { name: string; note: string | null; sortOrder: number; finalVendorId: string | null } }[] = [];

    tab.items.forEach((it, idx) => {
      const k = vKey(it.name);
      const occ = seenOcc.get(k) ?? 0;
      seenOcc.set(k, occ + 1);
      const existing = exByName.get(k)?.[occ] ?? null;
      const defaultVendorName = it.defaultVendor ?? it.visibleVendorSelectedSite;
      const finalVendorId = defaultVendorName ? (vendorByKey.get(vKey(defaultVendorName))?.id ?? null) : null;
      const data = { name: clean(it.name), note: it.notes || null, sortOrder: idx + 1, finalVendorId };
      const sourceKey = `RM-SEED:${cat.code}:${it.row}`;
      planned.push({ row: it.row, existing, key: sourceKey, data });
      if (!existing) toCreate.push({ sourceKey, categoryId: cat.id, isActive: true, ...data });
    });

    if (toCreate.length) {
      const r = await db.item.createMany({ data: toCreate, skipDuplicates: true });
      bump("created", "items", r.count);
    }
    const after = await db.item.findMany({ where: { categoryId: cat.id } });
    const bySource = new Map(after.map((i) => [i.sourceKey, i]));
    let updatedItems = 0;
    for (const p of planned) {
      const item = p.existing ?? bySource.get(p.key);
      if (!item) {
        warn(`${tab.tab} row ${p.row}: item not found after create`);
        continue;
      }
      itemIdByTabRow.set(`${tab.tab}|${p.row}`, item.id);
      const cur = after.find((a) => a.id === item.id)!;
      if (cur.name !== p.data.name || cur.note !== p.data.note || cur.sortOrder !== p.data.sortOrder || cur.finalVendorId !== p.data.finalVendorId || !cur.isActive) {
        await db.item.update({ where: { id: item.id }, data: { ...p.data, isActive: true } });
        updatedItems++;
      }
    }
    if (updatedItems) bump("updated", "items", updatedItems);

    // vendor rates (sparse: only a real price > 0 gets a row, per plan "0 or empty = missing")
    const exRates = await db.vendorRate.findMany({ where: { item: { categoryId: cat.id } } });
    const rateMap = new Map(exRates.map((r) => [`${r.itemId}|${r.vendorId}`, r]));
    const newRates: Prisma.VendorRateCreateManyInput[] = [];
    let updatedRates = 0;
    for (const it of tab.items) {
      const itemId = itemIdByTabRow.get(`${tab.tab}|${it.row}`);
      if (!itemId) continue;
      for (const [vname, raw] of Object.entries(it.rates)) {
        const v = vendorByKey.get(vKey(vname));
        const rate = num(raw);
        if (!v || rate === null || rate <= 0) continue;
        const ex = rateMap.get(`${itemId}|${v.id}`);
        if (!ex) newRates.push({ itemId, vendorId: v.id, rate });
        else if (Number(ex.rate) !== rate) {
          await db.vendorRate.update({ where: { id: ex.id }, data: { rate } });
          updatedRates++;
        }
      }
    }
    if (newRates.length) bump("created", "vendorRates", (await db.vendorRate.createMany({ data: newRates, skipDuplicates: true })).count);
    if (updatedRates) bump("updated", "vendorRates", updatedRates);

    // site qty / remark / vendor / tracking (sparse)
    const siteData = sites?.sites.find((s) => s.name.toLowerCase() === seedSite.name.toLowerCase());
    if (siteData) {
      const exSiteItems = await db.siteItem.findMany({ where: { siteId: site.id, item: { categoryId: cat.id } } });
      const siMap = new Map(exSiteItems.map((s) => [s.itemId, s]));
      const toCreateSi: Prisma.SiteItemCreateManyInput[] = [];
      let updatedSi = 0;
      const rowsWithData = new Set<number>([
        ...Object.keys(siteData.qty), ...Object.keys(siteData.remark), ...Object.keys(siteData.vendor),
        ...Object.values(siteData.tracking).flatMap((t) => Object.keys(t)),
      ].map(Number));
      const trk = (field: string, row: number) => siteData.tracking[field]?.[String(row)] ?? null;
      for (const row of rowsWithData) {
        const itemId = itemIdByTabRow.get(`${tab.tab}|${row}`);
        if (!itemId) continue;
        const qty = num(siteData.qty[String(row)]) ?? 0;
        const vendorName = siteData.vendor[String(row)];
        const data = {
          qty,
          remarkSize: clean(siteData.remark[String(row)]) || null,
          vendorId: vendorName ? (vendorByKey.get(vKey(vendorName))?.id ?? null) : null,
          poAmount: num(trk("amount", row)),
          boqLink: clean(trk("linkBoq", row)) || null,
          poLink: clean(trk("linkPo", row)) || null,
          approvedVia: clean(trk("approvedVia", row)) || null,
          link: clean(trk("link", row)) || null,
          advanceGiven: num(trk("advGiven", row)),
          stage: clean(trk("stage", row)) || null,
          followUp: clean(trk("followUp", row)) || null,
          remarks: clean(trk("remarks", row)) || null,
        };
        if (vendorName && !data.vendorId) warn(`${tab.tab} row ${row}: site vendor "${vendorName}" is not a known vendor (left on the item default).`);
        const ex = siMap.get(itemId);
        if (!ex) toCreateSi.push({ siteId: site.id, itemId, ...data });
        else if (
          Number(ex.qty) !== data.qty || ex.remarkSize !== data.remarkSize || ex.vendorId !== data.vendorId || ex.stage !== data.stage ||
          ex.remarks !== data.remarks || ex.followUp !== data.followUp || ex.boqLink !== data.boqLink || ex.poLink !== data.poLink ||
          ex.approvedVia !== data.approvedVia || ex.link !== data.link || Number(ex.poAmount ?? 0) !== Number(data.poAmount ?? 0) || Number(ex.advanceGiven ?? 0) !== Number(data.advanceGiven ?? 0)
        ) {
          await db.siteItem.update({ where: { id: ex.id }, data });
          updatedSi++;
        }
      }
      if (toCreateSi.length) bump("created", "siteItems", (await db.siteItem.createMany({ data: toCreateSi, skipDuplicates: true })).count);
      if (updatedSi) bump("updated", "siteItems", updatedSi);
    } else {
      warn(`${tab.tab}: no data for site "${seedSite.name}" in the .sites.json file.`);
    }

    // photos queue
    if (photos) {
      for (const [rowStr, p] of Object.entries(photos.photos)) {
        const itemId = itemIdByTabRow.get(`${tab.tab}|${rowStr}`);
        if (itemId && p.file) photosToDo.push({ tab: tab.tab, row: Number(rowStr), itemId, file: p.file, md5: p.md5, contentType: p.contentType, code: cat.code });
      }
      for (const [r, why] of Object.entries(photos.failed)) warn(`${tab.tab} row ${r}: photo was not exported (${why}).`);
    }
    console.log(`  ${tab.tab}: ${tab.items.length} items`);
  }

  // =========================================================================
  // 5. photos
  // =========================================================================
  console.log(`[5/6] Photos (${skipPhotos ? "skipped" : `${photosToDo.length} to check`})`);
  if (!skipPhotos) {
    const exPhotos = await db.itemPhoto.findMany({ where: { sortOrder: 0, itemId: { in: photosToDo.map((p) => p.itemId) } } });
    const phMap = new Map(exPhotos.map((p) => [p.itemId, p]));
    let done = 0, skipped = 0;
    const queue = [...photosToDo];
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const file = path.join(dir, p.file);
        if (!existsSync(file)) {
          warn(`${p.tab} row ${p.row}: photo file missing (${p.file}).`);
          continue;
        }
        const bytes = readFileSync(file);
        const hash = p.md5 ?? createHash("md5").update(bytes).digest("hex");
        const ex = phMap.get(p.itemId);
        if (ex?.url && ex.contentHash === hash) {
          skipped++;
          continue;
        }
        const publicId = `rm-seed/${p.code}/${p.row}`;
        let up: Awaited<ReturnType<typeof uploadItemPhoto>> | null = null;
        for (let attempt = 1; attempt <= 3 && !up; attempt++) {
          try {
            up = await uploadItemPhoto({ bytes, contentType: p.contentType ?? (file.endsWith(".png") ? "image/png" : "image/jpeg"), publicId });
          } catch (e) {
            if (attempt === 3) warn(`${p.tab} row ${p.row}: photo upload failed (${(e as Error).message.slice(0, 120)}).`);
            else await new Promise((r) => setTimeout(r, 1500 * attempt));
          }
        }
        if (!up) continue;
        await db.itemPhoto.upsert({
          where: { itemId_sortOrder: { itemId: p.itemId, sortOrder: 0 } },
          update: { storageKey: `cloudinary:${up.publicId}`, url: up.url, contentHash: hash },
          create: { itemId: p.itemId, sortOrder: 0, storageKey: `cloudinary:${up.publicId}`, url: up.url, contentHash: hash },
        });
        done++;
        if (!ex) bump("created", "photos");
        else bump("updated", "photos");
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    console.log(`  uploaded ${done}, unchanged ${skipped}`);
  }

  // =========================================================================
  // 6. counters + PO floor
  // =========================================================================
  console.log("[6/6] ID counters and PO numbering floor");
  const vendorRows = await db.vendor.findMany({ select: { code: true } });
  const counters = {
    vendor: Math.max(0, Number(manifest.idCounters?.ID_NEXT_VENDOR ?? 1) - 1, ...vendorRows.map((v) => parseVendorCodeNumber(v.code) ?? 0)),
    categoryVendor: cvMax,
  };
  const exCounters = await db.appSetting.findUnique({ where: { key: "idCounters" } });
  const merged = mergeCounters((exCounters?.value ?? null) as { vendor?: number; categoryVendor?: Record<string, number> } | null, counters);
  await db.appSetting.upsert({ where: { key: "idCounters" }, update: { value: merged }, create: { key: "idCounters", value: merged } });
  if (poFloor) {
    const cur = await db.appSetting.findUnique({ where: { key: "poSerialFloor" } });
    const curVal = cur?.value as { fy?: string; serial?: number } | null;
    if (!curVal || curVal.fy !== poFloor.fy || (curVal.serial ?? 0) < poFloor.serial) {
      await db.appSetting.upsert({ where: { key: "poSerialFloor" }, update: { value: poFloor }, create: { key: "poSerialFloor", value: poFloor } });
      bump("updated", "poSerialFloor");
    }
    const clash = await db.purchaseOrder.count({ where: { poNumber: { startsWith: `FF/PO/${poFloor.fy}/` } } });
    if (clash) warn(`${clash} website PO(s) already use the FF/PO/${poFloor.fy}/ series; numbering continues after the highest of them and the floor.`);
  }

  await verifyTotals(tabs, site.id, seedSite.name, readJson<{ values: Matrix }>(dir, "Dashboard.json")?.values ?? null);

  console.log("\n=== Summary ===");
  console.log("created:", JSON.stringify(stats.created));
  console.log("updated:", JSON.stringify(stats.updated));
  console.log(`warnings: ${stats.warnings.length}`);
}

function mergeCounters(
  cur: { vendor?: number; categoryVendor?: Record<string, number> } | null,
  next: { vendor: number; categoryVendor: Record<string, number> }
) {
  const cv: Record<string, number> = { ...(cur?.categoryVendor ?? {}) };
  for (const [k, n] of Object.entries(next.categoryVendor)) cv[k] = Math.max(cv[k] ?? 0, n);
  return { vendor: Math.max(cur?.vendor ?? 0, next.vendor), categoryVendor: cv };
}

function tabNameToCategory(tabs: { tab: ExportTab }[], tabName: string): string {
  return tabs.find((t) => t.tab.tab === tabName)?.tab.category ?? tabName.replace(/^RM - /, "");
}

/** The five interior categories of the original seed; anything new defaults to OPERATING (an Admin can't change it later, so it is stated in the summary). */
function guessGroup(category: string): "OPERATING" | "INTERIOR" {
  return ["planters", "lighting", "furniture", "wallpaper decor", "photo frames"].includes(vKey(category)) ? "INTERIOR" : "OPERATING";
}

// ---------------------------------------------------------------------------
// dry run
// ---------------------------------------------------------------------------
function dryRunReport(tabs: { tab: ExportTab; sites: ExportSites | null; photos: ExportPhotos | null }[], seedSite: SheetSite, idMaster: IdMaster) {
  console.log("\nDRY RUN — nothing is written. Per tab:");
  console.log("tab".padEnd(32), "items", "vendors", "siteRows", "photos");
  let problems = 0;
  for (const { tab, sites, photos } of tabs) {
    const sd = sites?.sites.find((s) => s.name.toLowerCase() === seedSite.name.toLowerCase());
    const siteRows = sd ? Object.keys(sd.qty).length : 0;
    const photoCount = photos ? Object.values(photos.photos).filter((p) => p.file).length : 0;
    console.log(tab.tab.padEnd(32), String(tab.items.length).padStart(5), String(tab.vendors.length).padStart(7), String(siteRows).padStart(8), String(photoCount).padStart(6));
    const names = new Map<string, number>();
    for (const it of tab.items) names.set(vKey(it.name), (names.get(vKey(it.name)) ?? 0) + 1);
    const dups = [...names.values()].filter((n) => n > 1).length;
    if (dups) console.log(`   note: ${dups} duplicate item name(s) (handled by occurrence order)`);
    if (!photos || photoCount === 0) { console.log("   WARN: no photos exported for this tab"); problems++; }
    if (!sd) { console.log(`   WARN: no data for "${seedSite.name}"`); problems++; }
    for (const v of tab.vendors) if (!idMaster.vendors.has(vKey(v)) && !JUNK_VENDOR.has(vKey(v)) && idMaster.vendors.size) console.log(`   note: vendor "${v}" has no ID Master code (a new V### will be assigned)`);
  }
  console.log(`\n${problems} thing(s) to look at. Re-run with RM_IMPORT=1 ... --apply to write.`);
}

// ---------------------------------------------------------------------------
// verification: the site's category totals in the DB vs the sheet's Dashboard row
// ---------------------------------------------------------------------------
async function verifyTotals(tabs: { tab: ExportTab }[], siteId: string, siteName: string, dashboard: Matrix | null) {
  console.log(`\n=== Rupee check: "${siteName}" — website vs sheet Dashboard ===`);
  const dash = readDashboardRow(dashboard, siteName);
  if (!dash) console.log("  (no Dashboard.json row for this site: showing website totals only)");

  const siteItems = await db.siteItem.findMany({
    where: { siteId },
    include: { item: { include: { vendorRates: true, category: { select: { name: true } } } } },
  });
  const byCategory = new Map<string, number>();
  for (const si of siteItems) {
    const rates = si.item.vendorRates.map((vr) => ({ vendorId: vr.vendorId, rate: vr.rate === null ? null : Number(vr.rate) }));
    const rate = finalRateOf(effectiveVendorId(si.vendorId, si.item.finalVendorId), rates);
    const k = vKey(si.item.category.name);
    byCategory.set(k, (byCategory.get(k) ?? 0) + amountOf(Number(si.qty), rate));
  }
  const rows: { category: string; website: number; sheet: number | null; diff: number | null }[] = [];
  for (const { tab } of tabs) {
    const k = vKey(tab.category);
    const website = Math.round((byCategory.get(k) ?? 0) * 100) / 100;
    const sheet = dash?.byCategory.get(k) ?? null;
    rows.push({ category: tab.category, website, sheet, diff: sheet === null ? null : Math.round((website - sheet) * 100) / 100 });
  }
  const webTotal = rows.reduce((s, r) => s + r.website, 0);
  console.log("category".padEnd(28), "website".padStart(16), "sheet".padStart(16), "difference".padStart(14));
  for (const r of rows) {
    console.log(r.category.padEnd(28), money(r.website).padStart(16), (r.sheet === null ? "n/a" : money(r.sheet)).padStart(16), (r.diff === null ? "n/a" : money(r.diff)).padStart(14), r.diff !== null && Math.abs(r.diff) > 0.5 ? "  <-- MISMATCH" : "");
  }
  console.log("TOTAL".padEnd(28), money(webTotal).padStart(16), (dash?.total === null || !dash ? "n/a" : money(dash.total!)).padStart(16), (dash?.total == null ? "n/a" : money(Math.round((webTotal - dash.total) * 100) / 100)).padStart(14));
  const mismatches = rows.filter((r) => r.diff !== null && Math.abs(r.diff) > 0.5);
  console.log(mismatches.length ? `\n${mismatches.length} mismatching categor${mismatches.length === 1 ? "y" : "ies"}: ${mismatches.map((m) => m.category).join(", ")}` : "\nAll compared categories match (within ₹0.50).");
}

// Neon (esp. through the pooler / after idle) drops connections now and then ("Can't reach database server",
// "Server has closed the connection"). The import is idempotent, so on such an error we simply run it again.
const TRANSIENT_DB_ERROR = /P1001|P1002|P1008|P1017|Can't reach database server|closed the connection|Connection terminated|Timed out fetching a new connection/i;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function runWithRetry(): Promise<void> {
  const maxAttempts = 6;
  for (let attempt = 1; ; attempt++) {
    try {
      await main();
      return;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (attempt >= maxAttempts || !TRANSIENT_DB_ERROR.test(msg)) throw e;
      const last = msg.split("\n").map((l) => l.trim()).filter(Boolean).pop();
      console.warn(`\nTransient DB error (attempt ${attempt}/${maxAttempts}): ${last}\nRetrying in ${attempt * 10}s (re-running is safe; counts in the summary add up across attempts)...`);
      await Promise.race([db.$disconnect(), sleep(5000)]);
      await sleep(attempt * 10_000);
    }
  }
}

runWithRetry()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(async () => {
    // $disconnect can hang when the DB is unreachable; never let that keep the process alive.
    await Promise.race([db.$disconnect(), sleep(5000)]);
    process.exit(process.exitCode ?? 0);
  });
