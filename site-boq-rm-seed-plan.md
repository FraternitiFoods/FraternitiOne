# Site BOQ — RM Master seed + blueprint (handoff for Claude Code)

Branch: `new-main` only. No branch switching. Minimal testing (a human will test). At the very end, give a plain summary of what you did, what is left, and every human step still pending.

---

## 0. Rules for you (Claude Code)

1. Work only on `new-main`.
2. Do all the work you can without a human. Stop and flag clearly only when you truly need one (credentials, a payment, running something in Google, a business decision).
3. The live Google Sheet must never be touched. The human makes a COPY of the sheet and the export runs only on the copy. The export script must be read-only: it must not write to cells, send emails, create triggers, or call any PO / email function.
4. Keep the whole stack free (Cloudinary free tier, existing Vercel + hosted Postgres).
5. Reuse what already exists in the website's Site BOQ page. It was built earlier from this same sheet (the sheet sync was removed on 12 Nov, so the website is now the master). Read it first, report what overlaps, then extend it. Do not rebuild what already works.
6. Behaviour must be the same as the sheet ("ditto"). The sheet's behaviour lives in its Apps Script code and its formulas. Those are your spec. The human has the script via clasp; ask for it or read it from the local clasp folder.
7. Keep the UI easy: the person filling it is an employee who only selects a site and enters quantities.

---

## 1. Mental model (plain words)

- There is ONE shared item list per category (Uniforms, Probes, Glassware, ... about 28 "RM - ..." tabs). Every site sees the same rows.
- A site does not have its own item list. A site only has its own **Qty** and **Remark/Size** per item. Items can be added to the list but never removed.
- **Rate is one per item for all sites.** Each item has vendor rate columns; a "Final Vendor" dropdown picks the vendor and FINAL RATE follows from it.
- Site amount = Qty x Final Rate. Totals roll up to category totals, site totals, and a dashboard.
- Purchase Order = pick Site + Category + Vendor, and a PO is built from the Qty already entered.
- **This is a one-time copy, not a sync.** After the import, the sheet and the website never talk again. The website is the master.

Because items are shared and qty is sparse, store it that way: a global catalog, plus a quantity row only when a site has a qty or remark for an item. A new site then automatically sees the full list with blank qty, and an item added later appears for every site. Do not copy the whole catalog per site.

```
ONE TIME:   RM sheet COPY --(read-only Apps Script)--> JSON files + photos in a Drive folder
            --> import script --> Postgres (catalog, vendors, rates, Mumbai qty) + Cloudinary (photos)

EVERY NEW SITE:  create site --> sees full catalog, qty blank --> fills qty --> totals / dashboard / PO
```

---

## 2. What was learned from the live sheet (verify, do not trust blindly)

Workbook name: `TULSI_Rate_Sheet_RM_plus_Interior` (about 71 MB, about 45 tabs). The live sheet is owned by reports@fraterniti.co.in, which belongs to a DIFFERENT colleague, not the human you are working with. The human you work with uses **tech@fraterniti.co.in**. The copy `RM EXPORT COPY (do not edit)` is already made and is owned by tech@. Everything you run (clasp, Apps Script, Drive output) happens under tech@ on the copy. Never hardcode any email address in the website.

- **Sites tab:** header row 4. Columns: S.No, Site Name, Short Code, Note, Opening Date, Legend, Outlet ID (auto). 18 sites now, max 30. Mumbai is site 3. New site = type the name in the next yellow row, then the script does the rest.
- **RM category tabs ("RM - Uniforms", "RM - Probes", "RM - POS & Printers", "RM - Kitchen Smallware", "RM - Glassware", "RM - DEWNOW", "RM - FOH & Bar", "RM - Cutleries", "RM - Ceramic Studio", "RM - FFPL x Global", "RM - Decor", "RM - Planters", "RM - Lighting", "RM - Furniture", "RM - Wallpaper & Decor", "RM - Photo Frames", "RM - Equipments", "RM - Gas", "RM - Ducting", "RM - Tiles", "RM - AC", "RM - Plywood", "RM - CCTV"):**
  - Row 1 title, row 2 instruction, row 3 SELECT SITE dropdown (D3) + site total, row 4 headers, items from row 5.
  - Columns: A S.No, B Picture (in-cell image), C Item/Description, D FINAL RATE, E Qty for the selected site, F Amount, G Remark/Size for the selected site, H Final Vendor (dropdown), then vendor rate columns (header = vendor name, varies per tab), then Total Qty (all sites), Total Cost, Notes.
  - Hidden columns further right hold every site's Qty (header = site name), then a second block with every site's Remark/Size. Furniture has extra columns. Read the headers of each tab; do not assume fixed positions.
  - Some tabs have a few helper columns (e.g. "automation"). Treat as formulas, not data.
- **Other tabs that carry behaviour:** Sites, Vendors, Categories, ID Master (Outlet ID / Category Code / Vendor Code, auto and never changes), Dashboard, Site Dashboard (opening date, reminders, ordered vs rate-entered), Purchase Order, PO Log, PO Tracker, PO Lines, PO Master, PO Item List, PO Discounts (hidden), PO Track Settings, Pending & Delayed, Dispatch Log, Receiving Log, BOQ Source, BOQ Import Report, READ ME.
- **Skip:** hidden "MUM - FOH&Bar Gogia Rates" and "IND - FOH&Bar Gogia Rates", "Size List PDF", BOQ Source, BOQ Import Report.
- **IDs:** Outlet ID = brand + location in full, e.g. `TULSI-AGRA`, `PAVITRA-VADODARA`. Then category code (e.g. UNI, GLS, FOH) then vendor code. Unique ID looks like `TULSI-AYODHYA-GLS-01`. Auto-created, never changes, never reused.
- **PO number format:** `FF/PO/26-27/0001` (FF/PO/financial year/running serial), generated by a button.
- **Delivered sites can be locked:** order done at that price, no further change, only Admin can lock/unlock. In the sheet this may be tied to a specific email address. In the website use the Admin role instead; do not copy any hardcoded email.
- **PO Track Settings tab (emails):** Dispatcher name and email, follow-up person email (gets the daily delay report), CC list, and a table of Site -> Supervisor name + email. These are settings, not constants: make them editable by Admin in the website. Do not copy the real addresses into code.

---

## 3. Decisions already made (do not re-ask)

| Topic | Decision |
|---|---|
| Seed | Mumbai becomes a real site with its actual Qty and Remark/Size, and its structure is the blueprint |
| Mumbai on the website | Does not exist yet: create it |
| Categories | All RM tabs listed above |
| New site | Sees the full shared catalog with blank qty |
| Items | Only ever added, never removed |
| Rates | One rate per item for all sites. Final Vendor picks the rate |
| Photos | Extract from the sheet, upload to Cloudinary (free), show on every item |
| Behaviour | Everything: qty entry, vendor/rate, totals, Dashboard, Site Dashboard, Purchase Order + tracking, add item/vendor/site, auto IDs, delivered-site lock |
| Roles | Admin edits everything. Employees only select a site and fill Qty and Remark |
| Sheet link | None after the one-time import |
| PO history | Old history NOT copied. PO numbering continues from the sheet's last PO number |
| Where | Inside the existing Site BOQ page |
| First test | Create TULSI Phoenix on the website and check it gets the full list, qty blank |
| UI look | Not specified: choose what is fastest to fill and consistent with the rest of the site |

---

## 4. Phases

### Phase 1 — Recon + export from a COPY of the sheet

Goal: get every piece of data and every photo out of a copy of the sheet into plain files.

1. Read the current Site BOQ page, its API routes, its database tables and its roles. Write `recon-site-boq.md`: what already exists, what overlaps, what to reuse, what is missing.
2. Read the sheet's Apps Script source (the behaviour spec) and write `sheet-behaviour-notes.md`: every menu action, trigger and rule, in plain words. Pay special attention to qty save/load, final rate lookup, add site, add item, vendor handling, ID generation, PO generation and numbering, delivered-site lock, Site Dashboard reminders.
3. Write a **read-only** Apps Script `export_rm_seed.gs` to run in the COPY. It must work one tab at a time (the file is about 71 MB, so a single run can hit the time limit) and write results to a Drive folder.
   - Output per category tab: items (row order, S.No, name, notes), vendor columns with rates, final vendor, final rate, the photo for each item, and for Mumbai only: Qty and Remark/Size. Also export every site's name and its qty/remark if it is cheap to do, in a separate file, so nothing is lost.
   - Output for Sites, Vendors, Categories, ID Master: full content.
   - Output for the PO and dashboard tabs (Purchase Order, PO Log, PO Tracker, PO Lines, PO Master, PO Item List, PO Discounts, PO Track Settings, Pending & Delayed, Dispatch Log, Receiving Log, Dashboard, Site Dashboard): structure and formulas (headers, formulas, dropdown validations), not the old PO data. This is for understanding the behaviour.
   - Also output the last used PO number.
   - A `manifest.json` listing every file, row counts and any warnings.
4. **Prove photo extraction on ONE tab first** (RM - Uniforms). Photos are in-cell images. Try the Apps Script in-cell image route first. If that does not work, say so and propose the next best route (for example reading the .xlsx export of the copy). If photos genuinely cannot be extracted, stop and tell the human; do not silently skip them.
5. Tell the human exactly how to run it (see Human steps).

Done when: the manifest exists and Mumbai's data plus photos for at least one tab are in the Drive folder, and the recon and behaviour notes are written.

Human steps: (a) Already done: the copy `RM EXPORT COPY (do not edit)` exists in tech@fraterniti.co.in. Work only in the copy. Do not run any PO or email menu item in the copy, because the sheet is wired to send real emails (see PO Track Settings: dispatcher, follow-up and CC addresses, and supervisor emails per site). (b) Paste the export script in the copy's Apps Script and run it tab by tab. (c) Download the output Drive folder to the project folder, for example `rm_seed/`.

### Phase 2 — Data model + one-time import

Goal: the database holds the catalog, vendors, rates, photos and Mumbai's qty.

1. Add (or extend) tables: Category (with code), Item (belongs to a category, S.No order, name, notes, photo URL, final vendor), Vendor (with code), ItemVendorRate (item + vendor + rate), SiteItemQty (site + item + qty + remark, sparse), plus whatever IDs the sheet's ID Master needs. Reuse existing tables where Phase 1 recon says they exist. Rate is stored once per item, not per site.
2. Write an **idempotent** import script: running it twice must not duplicate anything. It reads the `rm_seed/` files, creates Mumbai (brand TULSI, location MUMBAI, Outlet ID `TULSI-MUMBAI`), loads everything, uploads photos to Cloudinary and saves the URLs.
3. Put the Cloudinary settings in environment variables.
4. Verify: for Mumbai, each category total and the overall total in the website must match the sheet's Dashboard (Mumbai row) rupee for rupee. Print a comparison table. List every mismatch.

Done when: the import runs clean twice, photos show, and Mumbai's totals match the sheet.

Human steps: create the free Cloudinary account and give the keys (cloud name, API key, API secret) as env vars; run the import against the local DB, then against the hosted DB.

### Phase 3 — Site BOQ page: core behaviour

Goal: the page works like the sheet, with a friendlier layout.

1. Site selector at the top. Category tabs. Each category is a clean table: photo, item, final vendor, final rate, Qty, Amount, Remark/Size, with a site total and a category total. Large photo on click.
2. Qty and Remark autosave (the sheet's SAVE button existed only because of Apps Script; the website should not need one).
3. Final Vendor dropdown per item picks the rate; Total Qty and Total Cost across all sites.
4. Add new item to a category (appears for every site), add new vendor, add new site.
5. Creating a site on the website auto-generates its Outlet ID (brand + location in full, no short code), and the site immediately shows the full catalog with blank qty. Category and vendor codes and unique IDs behave as in the sheet and never change or repeat.
6. Roles: Admin can do everything. Employees can select a site and edit only Qty and Remark/Size. Never expose rate or vendor editing to employees.
7. Delivered-site lock: Admin can lock a site (order done at that price, no more changes), and unlock. Follow the sheet's script for exactly what freezes.
8. Existing "Site BOQ" users and data keep working. If there is old synced data from the earlier sheet sync, keep it consistent with the new tables or migrate it, and say which you did.

Done when: Mumbai opens with its data, a new site opens with the full list and blank qty, and qty changes update totals.

### Phase 4 — Dashboards, Purchase Order, tracking, and the Phoenix test

Goal: the rest of the sheet's behaviour, then prove it with a real new site.

1. Dashboard: site x category totals (new sites get their row automatically).
2. Site Dashboard: per-site opening date, "restaurant about to open" reminder, and which items are ordered / have rates entered.
3. Purchase Order: select Site + Category + Vendor, PO is built from the Qty entered. Includes PO number, date, item photos, GST and grand total, terms, signature line, and the Outlet / Category / Vendor IDs. Output as PDF and email-ready. Numbering is `FF/PO/26-27/0001`, continuing after the last number found in Phase 1, advancing on each new PO. Ask the human to confirm the last number.
4. PO tracking as in the sheet: PO Log, PO Tracker, Pending & Delayed, Dispatch Log, Receiving Log, per-PO discounts, plus the email settings from PO Track Settings (Admin-editable). Start empty (no old history). Follow the behaviour notes from Phase 1. While building and testing, never send real emails: use a log-only / test mode by default and let the human switch real sending on.
5. Phoenix test: create TULSI Phoenix through the website. Check that it gets the full catalog with blank qty, can fill qty, shows on the Dashboard, and can generate a PO.
6. Final summary for the human: what was built, what was reused, what differs from the sheet (and why), pending human steps, and anything you could not do.

Done when: Phoenix works end to end and the final summary is written.

---

## 5. Open items to flag (do not guess)

- Last used PO number (find it in the sheet copy, ask the human to confirm).
- Which fields the website's create-site form already has (brand, location, opening date) and whether more are needed.
- Exact lock behaviour for a delivered site (read the script).
- If photos cannot be extracted from the copy, how to proceed.
- GST rate and PO terms text: take from the sheet's Purchase Order tab; ask only if they are unclear.
