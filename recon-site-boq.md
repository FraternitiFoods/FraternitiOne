# Recon: existing Site BOQ vs the RM seed plan (2026-12-02, branch `new-main`)

Source: read of `src/app/(app)/site-boq/**`, `src/lib/**`, `prisma/schema.prisma`, `plan.md`. Items marked **(confirmed)** were read in code; **(inferred)** were deduced.

## 1. What already exists (reuse)

| Area | Where | State |
|---|---|---|
| Pages | `src/app/(app)/site-boq/` : Overview, Site view, Items & Qty, Vendors, Purchase Orders (+`new`, `[id]`), Sites, Settings | working (confirmed) |
| Writes | Server Actions (`items/actions.ts`, `vendors/actions.ts`, `sites/actions.ts`, `purchase-orders/actions.ts`, `settings/actions.ts`); one API route: `api/site-boq/purchase-orders/[id]/pdf` | confirmed |
| Qty / remark autosave | `items/_components/qty-cell.tsx`, `remark-cell.tsx` (save on blur if changed) | confirmed — already no SAVE button |
| Totals | `lib/boq-calc.ts` (`finalRateOf`, `amountOf`), Overview = site x category totals, `site-view` = opening reminders + pending | confirmed |
| PO | `lib/po-calc.ts`, `po-number.ts`, `po-pdf.ts` (pdf-lib), PO create form, snapshots (company/vendor/site/terms JSON) | confirmed |
| Lock | `Site.isLocked/lockedAt/lockedById`, `SiteItem.lockedRate`; `lib/site-boq-write-guard.ts`; Admin-only lock/unlock in `sites/actions.ts` | confirmed — freezes qty/remark/tracking for **every** role incl. Admin |
| Settings | `AppSetting` key/value via `lib/app-settings.ts` (14 keys: mode, company, GST default, payment terms, delivery days, PO terms, urgent/soon days, poNumberPrefix, signatory…) | confirmed |
| Roles | `BOQ_VIEW_ROLES`, `BOQ_EDIT_ROLES` (Admin, Operations, PM, Interiors), `PO_ROLES` (+Accounts); Admin-only: items, rates, vendors, sites, settings, lock | confirmed (`lib/role-access.ts`, `lib/permissions.ts`) |
| Audit | `lib/audit.ts writeAuditEvent` | confirmed |
| Email | `lib/email.ts` (Resend) — only password-setup email today | confirmed |
| Storage | `lib/storage.ts` (Backblaze B2 / S3). No Cloudinary anywhere in repo | confirmed |

## 2. Overlap with the new plan
- "Employees only select a site and fill Qty/Remark" == `BOQ_EDIT_ROLES` + `canEditSiteItemTracking`; "Admin edits everything" == `canEditItems/Vendors/Sites/Settings`. No new role needed.
- Sparse qty rows == `SiteItem @@unique([siteId,itemId])`, default qty 0 — already the plan's model ("a new site sees the full catalog, qty blank").
- Lock + `lockedRate` already cover the "delivered site" behaviour; only the per-site vendor change must be added to the guard.

## 3. What is missing (to build)
1. `Category.code`, `Vendor.code`, per-category vendor code (`CAT-NN`), unique ID.
2. `Site.brand`, `Site.location`, `Site.outletId` (unique). Site form has only name/shortCode/openingDate/note; `sourceKey` is `WEB-<uuid>` for website sites.
3. Per-site Final Vendor (`SiteItem.vendorId`): the sheet has it (default + per-site); website has only a global `Item.finalVendorId`.
4. Nothing on the website creates vendors or categories (only the removed import did). Items have no photo upload; `ItemPhoto` rows are only read for PO lines.
5. Photos: B2 `storageKey` only; no thumbnail anywhere in the Items page; Cloudinary not wired.
6. PO number: current format `prefix-year-NNNN`; sheet uses `FF/PO/<FY>/<NNNN>` per Apr–Mar FY. No discount %, no IDs on the PDF, no PO email.
7. PO tracking: no dispatch/receiving logs, tracker, pending/delayed, track settings, daily delay report.
8. `mode` default `SHEET_LIVE` blocks `siteItem`/`item`/`site` writes until an Admin flips to `WEBSITE_LIVE` (Settings). Production is therefore read-only for BOQ until that flip.
9. Prod catalog (categories/items/vendors) is empty or stale after the 2026-11-25 sync removal and the 2026-12-02 clean-slate (38 sync sites removed).

## 4. Risks / constraints noted
- `.env` DB is the Neon **preview** branch; no separate test DB. Everything written by tests must be cleaned (CLAUDE.md). The RM import (Mumbai + catalog) is intended data and stays in preview; Phoenix and any PO/audit/token test rows are deleted.
- Existing 21-category seed (`lib/boq-categories.ts`) vs 23 RM tabs in the sheet: import matches by name and adds the missing ones; it must not duplicate.
- `Item` has no unique `(categoryId, name)`; the import therefore keys items on a stable `sourceKey` built from `(category, S.No order, name)`.
- Public (no-login) token pages are a new trust boundary: random tokens stored hashed, expiring, single-purpose, rate-limited, exposing only the one PO/site's lines.
- The sheet script folder `rm-sheet-script/` contains hardcoded company email addresses: it is git-ignored and nothing from it is copied into code.
