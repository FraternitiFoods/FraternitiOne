# HANDOFF — RM seed / Site BOQ blueprint (read this FIRST in a new chat)

Written 2026-12-02. Branch: `new-main` (work only here; nothing committed or pushed yet — all changes are uncommitted).
User talks Hinglish, wants short plain answers, **minimal testing** (they test themselves), never push without asking, never touch the live Google Sheet.
Spec/handoff: `site-boq-rm-seed-plan.md` (the original brief). Full plan I approved: `C:\Users\gupta\.claude\plans\pasted-content-id-86aa-read-site-boq-rm-humble-nest.md`. Dated log: `plan.md` bottom entry "2026-12-02 — RM seed blueprint".
Also read: `recon-site-boq.md` (website state), `sheet-behaviour-notes.md` (sheet rules in plain words).

## What this project is
One-time copy of the Google Sheet `TULSI_Rate_Sheet_RM_plus_Interior` (~28 "RM - <Category>" tabs, shared item list per category, per-site qty/remark/vendor) into the website's existing Site BOQ module (Next.js 16 + Prisma/Postgres). After the import the website is the master; no sync. Photos go to Cloudinary (keys already in `.env.local`).

## Decisions made (do not re-ask)
- **Per-site Final Vendor**: `SiteItem.vendorId` (nullable) overrides the item default `Item.finalVendorId`. Rate stays one per (item, vendor). First qty entry on a site copies the item's default vendor onto it (sheet behaviour).
- **PO tracking forms**: no-login emailed token links `/track/<token>` (replaces Google Forms). Token = 32 random bytes, only SHA-256 stored, expires (setting `trackLinkDays`, default 30), rate-limited 10/hour per PO.
- **Emails default LOG_ONLY** (setting `emailMode`); nothing is sent until an Admin switches to LIVE.
- **Phoenix test data is deleted after the test** (repo rule: `.env` DB is the shared Neon PREVIEW branch, cleanup is mandatory). Mumbai + catalog from the import are real data and stay.
- "Employees" = existing `BOQ_EDIT_ROLES` (Admin/Ops/PM/Interiors edit qty+remark); Admin-only for items, vendors, per-site vendor, sites, lock, settings.
- Old PO history is NOT copied. PO numbering continues after the sheet's last number.

## What is built (all uncommitted, typecheck/lint/383 unit tests green at last run)
- **Migration** `prisma/migrations/20261202120000_rm_seed_blueprint` (additive, applied to PREVIEW DB only; prod NOT migrated). Adds: `Category.code`, `Vendor.code`, `CategoryVendor.code`, `Site.brand/location/outletId`, `SiteItem.vendorId`, `ItemPhoto.url/contentHash` (`IF NOT EXISTS`, the column already existed on preview), `PurchaseOrder` discountPercent/discountAmount/expectedDispatchOn/expectedDeliveryOn/dispatchMailSentAt/deliveryMailSentAt/vendorMailSentAt, tables `PoDispatch`, `PoReceiving`, `PoTrackToken`.
- **Libs** (`src/lib`): `site-ids.ts` (+test; Outlet/category/vendor code rules from sheet IDs.js), `rm-ids.ts` (DB allocation, usable from scripts), `qty-rules.ts` (Tiles +10%, `58*141` -> sq ft for Wallpaper/Photo Frames), `boq-calc.ts` (`effectiveVendorId`, Stage rules `STAGE_OPTIONS`, `isOrdered`, `isNotApplicable` "Nahi jaata"), `boq-data.ts` (per-site vendor in computed entries), `po-calc.ts` (per-site vendor lines, discount before GST), `po-number-format.ts` + `po-number.ts` (`FF/PO/26-27/0001`, IST FY Apr-Mar, floor from setting `poSerialFloor`), `po-pdf.ts` + `po-pdf-build.ts` (discount line, ID line, Cloudinary/B2 photos; shared by the PDF route and the vendor mail), `cloudinary.ts` + `cloudinary-url.ts`, `po-tracking.ts` (+test; status rules), `po-tracking-data.ts`, `po-tracking-jobs.ts` (daily reminders + delay report), `po-mail.ts` (`deliverMail` honours emailMode; `emailVendorPo` uses the LIVE vendor email), `track-token-core.ts` + `track-token.ts`, `po-track-input.ts`, `app-settings.ts` (new keys: siteBrands, idCounters, emailMode, poSerialFloor, trackDispatcherName/Email, trackFollowUpEmail, trackCc, trackSupervisors, trackLinkDays; default poNumberPrefix now `FF/PO`), `email.ts` (generic `sendEmail`).
- **UI/actions** under `src/app/(app)/site-boq/`: Sites page (brand/location fields, Outlet ID column; `createSite` + dashboard-created sites both allocate an Outlet ID), Items page (photo thumbnail, per-site vendor dropdown `vendor-cell.tsx`, Add category, qty rules applied server-side), Vendors page (Add vendor), Stage dropdown in tracking drawer, PO create form (discount %), PO detail ("Track & email" button), new `tracking/` (list = Pending & Delayed / All POs, `[id]` detail with expected dates, dispatch/receiving logs, form-link buttons, vendor email button, `settings/` Admin-only incl. email mode, dispatcher, follow-up, CC, per-site supervisors, brands). Public `src/app/track/[token]/`. Cron route `src/app/api/cron/po-tracking/route.ts` + `vercel.json` cron `30 3 * * *` (needs `CRON_SECRET`; refuses to run without it). `proxy.ts` allows `/track/`.
- **Scripts**: `rm-sheet-script-export/export_rm_seed.gs` (read-only export, run in the sheet COPY), `scripts/import-rm-seed.ts`, `scripts/backfill-outlet-ids.ts`, `scripts/tmp-e2e-rm-seed.ts` (Phoenix test, cleans up in `finally`; also `tmp-e2e-m6-purchase-orders.ts` updated for the new PO number format).
- `.gitignore` now ignores `/rm-sheet-script/` (contains hardcoded company emails) and `/rm_seed/` (exported business data). `.env.example` documents `CLOUDINARY_*` and `CRON_SECRET`.

## NEVER RUN / NOT VERIFIED
- The export script has never been run (needs the sheet COPY). Import, Mumbai rupee check, Cloudinary uploads, real email, Vercel cron, prod migration: all unverified.
- **Last `tmp-e2e-rm-seed.ts` run reported "2 CHECK(S) FAILED" and I did not look at which** (user told me to stop testing; Neon free-plan cold-start/connection drops also hit the runs: "Can't reach database server" on the first try is normal, just retry). Earlier run: 17 checks passed (Phoenix creation, TULSI-PHOENIX, blank qty, autosave + vendor default, Overview row, PO number format, 10% discount, PDF, no-login dispatch, expired/junk token) and the mail check passed after a fix. Re-run once to see the 2 failures: `pnpm dev` in one terminal, then `npx tsx scripts/tmp-e2e-rm-seed.ts`. The script now guarantees cleanup in `finally`; if it still crashes, sweep with a Prisma query (Phoenix site, user `tmp-e2e-rmseed-admin@example.com`, fixture sites `S-FIX-*`, AppSetting rows) and report counts.
- Preview DB state right now: clean of test data (verified 0 leftovers). **The AppSetting table had NO rows before tests**, so test rows were deleted, not restored (defaults apply: mode = SHEET_LIVE).

## Pending steps — HUMAN (user), in order
**A. Export (sheet COPY `RM EXPORT COPY (do not edit)`, owner tech@fraterniti.co.in, never the live sheet)**
1. Open the copy -> Extensions -> Apps Script -> "+" -> Script -> name `export_rm_seed`.
2. Paste the whole of `rm-sheet-script-export/export_rm_seed.gs`, Save.
3. Function dropdown -> `rmx_exportUniformsOnly` -> Run -> allow permissions (Drive + Sheets + "connect to external service" = only to download the sheet's own in-cell photos).
4. In Drive folder `rm_seed_export` check `RM_-_Uniforms.json` and `photos/RM_-_Uniforms/*.jpg`. **If no photos came out, stop and tell Claude** (fallback = xlsx export route).
5. Run `rmx_exportNext` again and again until the log says "ALL DONE".
6. Download the whole Drive folder to `C:\Fraterniti One\rm_seed\` (the import also accepts `rm_seed\rm_seed_export\`).
7. Open `manifest.json`: read `lastPo` -> confirm the last PO number with the sheet owner. Also check `warnings` per step.
8. Do NOT run any PO / tracking / email menu item in the copy (it sends real emails).
Optional: `rmx_exportPoMasterVendors` -> `po_master_vendors.json` (vendor address/GSTIN/phone/email).

**B. Tell Claude** the confirmed last PO number (e.g. `FF/PO/26-27/0123`).

**C. Later (human):** run the import on the hosted DB; prod: deploy code FIRST, then `prisma migrate deploy` (needs user's explicit OK; `PROD_DIRECT_URL` env is stale, see memory); add `CLOUDINARY_*` and `CRON_SECRET` on Vercel; flip Settings -> mode to `WEBSITE_LIVE`; fill Tracking settings (dispatcher, follow-up, CC, per-site supervisors) then maybe set email mode LIVE; run `scripts/backfill-outlet-ids.ts` once for existing sites; fill vendor contact details (email for PO mail).

## Next steps for Claude (once `rm_seed/` exists)
1. `npx tsx scripts/import-rm-seed.ts --last-po "<confirmed>"` = DRY RUN first (prints per-tab counts, warns about missing photos / site data). It auto-picks the one Sites row containing "mumbai" (override `--site "<name>"`).
2. Then `RM_IMPORT=1 npx tsx scripts/import-rm-seed.ts --apply --last-po "<confirmed>"` against the preview DB (`.env`; prints host only). Check the printed "Rupee check" table: Mumbai per-category totals vs the sheet's `Dashboard.json` row; list every mismatch. Run it twice to prove idempotency (second run must create 0).
3. Likely mismatch causes to check: per-site vendor `vendor` map not exported for a tab (`warnings` in manifest), tiles/size qty rules, vendors with duplicate names, `Dashboard.json` header layout (reader expects header row with "Site" in column A).
4. Items in the import get `sourceKey = RM-SEED:<CATCODE>:<sheet row>`; categories matched by name via `vKey`; new categories default to OPERATING except the five interior ones.
5. User asked for a final plain summary at the very end: built / reused / differs from sheet and why / pending human steps (use sections above).
6. Optionally commit on `new-main` (user said work only on `new-main`; never push without fresh OK; commit message ends with the Co-Authored-By line from the session reminder).

## Gotchas learned
- Next.js here has breaking changes: read `node_modules/next/dist/docs/` before Next code; `revalidateTag` needs 2 args, use `updateTag` in Server Actions; after adding routes run `npx next typegen` or `tsc` shows `AppRoutes` errors; a dev server running regenerates `.next/dev/types` and can cause a transient tsc error from there.
- "use server" files may only export async functions: zod schemas live in `lib/po-track-input.ts`; a function called from a Server Component cannot live in a "use client" file (bug fixed: `tracking/_components/date-input.ts`).
- Neon preview DB: first connection after idle often fails with P1001; retry. Scripts run during a dev server can hit "connection pool timeout".
- Windows/Git Bash here: heredocs with `$` and Python `\d` warnings are harmless; edit multi-line files via Write/Edit or small scratch scripts, not nested quotes.
- Never print secrets from `.env`/`.env.local`; never put a production DB URL in any file; do not run `scripts/ci-smoke.ts` locally.
- `rm-sheet-script/` is the sheet's Apps Script source (behaviour spec). Do not copy its hardcoded emails into code.
