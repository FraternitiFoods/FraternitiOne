import type { Prisma } from "@prisma/client";
import type { IdCounters } from "@/lib/app-settings";
import {
  buildOutletId,
  DEFAULT_BRANDS,
  formatCategoryVendorCode,
  formatVendorCode,
  makeCategoryCode,
  parseCategoryVendorCode,
  parseVendorCodeNumber,
  splitOutlet,
} from "@/lib/site-ids";

/**
 * DB-backed allocation of Outlet / category / vendor / category-vendor IDs
 * (rules are in the pure `site-ids.ts`, ported from the sheet's IDs.js).
 * No "server-only" and no runtime import of app-settings/db on purpose: the
 * one-off scripts (scripts/import-rm-seed.ts, backfill) use these too.
 * Every function takes the caller's transaction so the new ID and the row
 * that carries it are committed together.
 *
 * "Never changes, never reused": vendor and category-vendor numbers come from
 * monotonic counters stored in AppSetting `idCounters`, and are also at least
 * one above the highest code still in the table — so deleting a vendor can
 * never hand its code to someone else. The unique indexes on the code columns
 * are the last line of defence against two admins allocating at once.
 */
type Tx = Prisma.TransactionClient;

async function readCounters(tx: Tx): Promise<IdCounters> {
  const row = await tx.appSetting.findUnique({ where: { key: "idCounters" } });
  const raw = (row?.value ?? null) as Partial<IdCounters> | null;
  return {
    vendor: typeof raw?.vendor === "number" ? raw.vendor : 0,
    categoryVendor: { ...(raw?.categoryVendor ?? {}) },
  };
}

async function writeCounters(tx: Tx, counters: IdCounters): Promise<void> {
  await tx.appSetting.upsert({
    where: { key: "idCounters" },
    update: { value: counters },
    create: { key: "idCounters", value: counters },
  });
}

/** BRAND-LOCATION, with -2/-3 appended if that outlet ID is already taken. */
export async function allocateOutletId(tx: Tx, brand: string, location: string): Promise<string> {
  const used = new Set(
    (await tx.site.findMany({ where: { outletId: { not: null } }, select: { outletId: true } })).map((s) => s.outletId as string)
  );
  return buildOutletId(brand, location, used);
}

/** 3-letter code for a category that has none yet (the sheet's fixed code when it is one of the original categories). */
export async function allocateCategoryCode(tx: Tx, categoryName: string): Promise<string> {
  const used = new Set(
    (await tx.category.findMany({ where: { code: { not: null } }, select: { code: true } })).map((c) => c.code as string)
  );
  return makeCategoryCode(categoryName, used);
}

/** The next V### vendor code (one per vendor, shared across the categories it serves). */
export async function allocateVendorCode(tx: Tx): Promise<string> {
  const counters = await readCounters(tx);
  const existing = await tx.vendor.findMany({ where: { code: { not: null } }, select: { code: true } });
  const maxExisting = existing.reduce((m, v) => Math.max(m, parseVendorCodeNumber(v.code) ?? 0), 0);
  const next = Math.max(counters.vendor, maxExisting) + 1;
  await writeCounters(tx, { ...counters, vendor: next });
  return formatVendorCode(next);
}

/** The next <CAT>-NN code for a vendor serving this category. The category must already have a code. */
export async function allocateCategoryVendorCode(tx: Tx, categoryId: string): Promise<string> {
  const category = await tx.category.findUnique({ where: { id: categoryId }, select: { code: true } });
  if (!category?.code) throw new Error("Category has no code yet.");
  const catCode = category.code;

  const counters = await readCounters(tx);
  const existing = await tx.categoryVendor.findMany({ where: { code: { startsWith: `${catCode}-` } }, select: { code: true } });
  const maxExisting = existing.reduce((m, cv) => {
    const parsed = parseCategoryVendorCode(cv.code);
    return parsed && parsed[0] === catCode ? Math.max(m, parsed[1]) : m;
  }, 0);
  const next = Math.max(counters.categoryVendor[catCode] ?? 0, maxExisting) + 1;
  await writeCounters(tx, { ...counters, categoryVendor: { ...counters.categoryVendor, [catCode]: next } });
  return formatCategoryVendorCode(catCode, next);
}

/**
 * Links a vendor to a category (creating the link if needed) and makes sure
 * the link has its <CAT>-NN code. Idempotent: an existing code is kept.
 */
export async function ensureCategoryVendor(tx: Tx, categoryId: string, vendorId: string): Promise<void> {
  const existing = await tx.categoryVendor.findUnique({ where: { categoryId_vendorId: { categoryId, vendorId } } });
  if (existing?.code) return;
  const code = await allocateCategoryVendorCode(tx, categoryId);
  if (existing) {
    await tx.categoryVendor.update({ where: { categoryId_vendorId: { categoryId, vendorId } }, data: { code } });
  } else {
    await tx.categoryVendor.create({ data: { categoryId, vendorId, code } });
  }
}

/**
 * Brand + location + Outlet ID for a new site. An explicit brand AND location
 * (from the create-site form) win; otherwise they are derived from the typed
 * site name exactly like the sheet does ("TULSI Phoenix" -> TULSI / PHOENIX).
 * The brand list is an Admin-editable setting (`siteBrands`).
 */
export async function resolveOutlet(
  tx: Tx,
  siteName: string,
  explicit?: { brand?: string | null; location?: string | null }
): Promise<{ brand: string; location: string; outletId: string }> {
  const row = await tx.appSetting.findUnique({ where: { key: "siteBrands" } });
  const brands = Array.isArray(row?.value) ? (row.value as string[]) : [...DEFAULT_BRANDS];

  let brand = (explicit?.brand ?? "").trim().toUpperCase();
  let location = (explicit?.location ?? "").trim().toUpperCase();
  if (!brand || !location) {
    const split = splitOutlet(siteName, brands);
    brand = brand || split.brand;
    location = location || split.location;
  }
  const outletId = await allocateOutletId(tx, brand, location);
  return { brand, location, outletId };
}
