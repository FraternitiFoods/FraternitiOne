# Sheet behaviour notes (spec for the website) — from `rm-sheet-script/` (copy of the live script)

Plain words, with the script file where each rule lives. The website must behave the same unless "Differs" says otherwise.

## 1. Triggers and menu
- Menu "Rate Sheet Automation" (`Code.js` onOpen): add/remove site, add item, reload site, per-site Final Vendor setup/checks, tracking columns, photos-in-cell, BOQ import (from another sheet), site LOCK / UNLOCK. Other menus: "IDs" (sync IDs), "PO Tracking".
- Edit handler (`onEditMain`): routes by tab — `Sites` → site list change; `Categories` → new category; `RM - *` → qty/remark/vendor/tracking save + site load.
- Time triggers: ID sync every 10 min; PO tracking poll every 5 min; delay report daily ~9 AM; Site Dashboard refresh every 30 min; optional BOQ auto-sync every 10 min.
- **Differs:** the website needs none of this. Triggers become: save on blur (already done), a daily cron for tracking emails.

## 2. Qty / Remark / vendor save and load
- Each RM tab has one visible set of columns for the **selected site** (D3). Edit → written to that site's hidden column (slot = row of the site in `Sites!B5:B34`). Switch site → loaded back. Site name is in row 4 of every hidden block.
- Hidden blocks (30 sites each): Qty, Remark/Size, 9 tracking fields (Amount, Link of BOQ, Link of PO, Approved Via, Link, Adv Given, Stage, Follow Up, Remarks), per-site Final Vendor (+ a DEFAULT column), optional Fabric photo (Furniture).
- **Tiles:** qty typed gets +10% extra (`EXTRA_QTY_PCT`). **Wallpaper & Photo Frames:** typing a size like `58*141` in Remark gives qty = sq inches / 144.
- **Per-site Final Vendor (`PerSiteVendor.js`):** H sets the item's DEFAULT vendor; typing a qty where the site's vendor is blank copies the DEFAULT into that site; a new site starts with all DEFAULT vendors. Rate is looked up from the vendor chosen for **that site**.
- **Differs:** none — website keeps default + per-site override (decision of 2026-12-02). Employees can't change vendors on the website (Admin-only); in the sheet anyone could.

## 3. Formulas
- FINAL RATE (D) = rate in the vendor column named by Final Vendor (H) for the selected site; blank vendor → 0.
- Amount (F) = rate x qty (selected site). Total Qty (Q) = sum over all sites. Total Cost (R) = sum over sites of qty x that site's vendor rate.
- Pending Amount (tracking) = Amount − Advance given.
- Dashboard / Site Dashboard: per site and category = sum(qty x site's vendor rate).

## 4. Add site / item / vendor / category, IDs
- Add site: type the next free cell in Sites (max 30). Headers written to all blocks; rename keeps data; duplicates reverted; Remove shifts everything (destructive). **Differs:** website has no 30 limit and no remove (sites are deactivated).
- Add item: type in the first free row (formats/validations copied). Items are never removed.
- Vendors live in the `Vendors` tab (header = category, up to 8 per category) and in the RM tab vendor header cells I4:P4 (formulas). **Limit: 8 vendor columns per tab** in the sheet. **Differs:** website `VendorRate` has no such cap.
- Add category: type in `Categories`; the script clones a template RM tab.
- IDs (`IDs.js`): Outlet ID = `BRAND-LOCATION` (brands TULSI, BLINKK, BLINK, PAVITRA, MADURAI; first word in the list = brand, rest = location, none left = `MAIN`; unknown first word → brand TULSI + whole name as location; collisions get `-2`, `-3`). Category code 3 letters (UNI PRB POS KSW GLS DEW FOH CUT CER FFG DEC PLN LGT FUR WPD PHF EQP GAS DCT TIL ACN PLY, others auto). Vendor ID `V001…` (counter `ID_NEXT_VENDOR`). Vendor code `CAT-NN` per category (counter `ID_CV_COUNTERS`). Unique ID = `OUTLET-VENDORCODE`, e.g. `TULSI-AYODHYA-GLS-01`. Never change, never reused.

## 5. Delivered-site lock (`LockSite.js`)
- Only a hardcoded admin email may lock/unlock. Lock reads every RM tab's qty>0 rows for the site, stores static lines (date, site, category, S.No, item, qty, rate, amount, vendor, remark) in `Locked Orders`, adds the site to the locked list (max 30), warns if qty>0 with rate 0.
- What freezes: any edit of that site's Qty, Remark, tracking fields, Fabric photo and Final Vendor is reverted. BOQ import skips it. Not frozen: vendor rate columns, Sites tab, PO / Dashboard formulas.
- Unlock removes it from the list and stamps "UNLOCKED dd-MMM-yyyy" on the stored lines.
- **Differs:** Admin role instead of an email; `SiteItem.lockedRate` snapshot instead of a sheet copy; the website additionally freezes the site's per-site vendor changes (equivalent to the sheet freezing H). Website lock freezes Admin too until unlock.

## 6. Purchase Order (`PurchaseOrder.js`)
- Panel: sites (multi, `; `-separated), category, vendor(s), GST % (default 18), PO date, delivery days (default 7), payment terms (default "50% advance, balance delivery ke baad (7 din ke andar)"), 4 terms lines, company name/address/GSTIN-phone-email line/signatory, discount %.
- Items = qty>0 rows of the category for the chosen sites whose site-vendor = the chosen vendor, with photo, remark/size, qty, rate, amount. Up to 285 items.
- Subtotal − discount (percent, remembered per site|category|vendor key) → GST on the remainder → grand total, amount in words (Indian lakh/crore). Delivery by = PO date + days.
- PO number **only on [PO CONFIRM]**: `FF/PO/<FY>/<NNNN>`, FY by IST date (Apr–Mar), serial = max serial found in PO Log for that FY + 1, restarts 0001 each FY, held under a lock. Draft shows "DRAFT". Confirm writes PO Log (no, date-time, site, category, vendor, items, total, key, confirmed-by).
- Signature is text only ("For <Company>", "Vendor acceptance (sign & stamp)", signatory). Logo embedded.
- PDF = sheet export (A4, 0.3in margins); also item-list PDF (no rates) and Excel. Email: vendor's email from PO Master, subject "Purchase Order <no> - <site> (<cat>)", PDF attached; blocked for drafts and for multi-vendor POs.
- **Differs:** website builds the PDF with pdf-lib (existing), numbering moves to the FY format after the confirmed last number; Excel export and item-list PDF not rebuilt unless asked; multi-site PO is kept only if the existing `createPurchaseOrders` already supports it (it creates one PO per vendor for one site).

## 7. PO tracking (`PO_Tracking.js`)
- After confirm, lines are copied to `PO Lines` (one row per item per site; split read from Remark text like `Site: qty`). `PO Tracker` = one row per PO+site with expected dispatch/delivery dates typed in by a person. Dispatch and Receiving come from per-PO-per-site Google Forms into `Dispatch Log` / `Receiving Log`.
- Line status: Pending (0) / Partial / Complete / Excess. Overall: Received → Partially Received → Delivery Delayed (dispatched, expected delivery < today) → Dispatched → Partially Dispatched → Dispatch Delayed (expected dispatch < today) → Awaiting Dispatch. Days Delayed = today − expected date for the delayed states. Receiving "with damage" is a separate status.
- Emails: dispatcher 1 day before expected dispatch (after 9 AM) with dispatch-form link; site supervisor 1 day before expected delivery with receiving-form link; daily delay report to the follow-up address (POs in Dispatch/Delivery Delayed, by days delayed). CC list applies.
- Settings (`PO Track Settings`): dispatcher name+email, follow-up email, CC list, site → supervisor name + email(s). **Differs:** all editable by Admin in the website, stored in DB; Google Forms → emailed no-login token pages (decision 2026-12-02); emails default to LOG_ONLY.

## 8. Site Dashboard (`SiteDashboard.js`)
- Opening-date banner: no date → pink warning; ≤0 "opened"/"AAJ khul rahi hai"; ≤7 red/Urgent; ≤15 orange/Jaldi; ≤30 yellow/Is mahine; else green/Time hai. All-sites table sorted by those states.
- Per category: items with qty>0 (excluding Stage "Nahi jaata"), ordered (Stage in PO Raised / Ordered / Dispatched / Delivered), not ordered, rates missing (qty>0 and site-vendor rate 0 or vendor blank), order value, PO amount, advance, pending. "Kya baaki hai" list: rows with qty but no rate or not ordered, max 500; can mark "Nahi jaata".
- No email is sent from it.

## 9. Photos
- Column B holds one in-cell image per item (several photos are pre-composed into one). Read as `CellImage`; `getContentUrl()` fetched with the script's OAuth token gives the bytes (proven pattern: `SizePdf.js`, and the 2025-11-19 photo sync). Limits: very large workbook ("Service Spreadsheets failed" retries), 6-min run limit, 429s on fetch.

## 10. Layout assumptions
- Tabs named `RM - <Category>`; row 4 header, items from row 5; fixed columns A S.No, B Photo, C Item, D FINAL RATE, E Qty, F Amount, G Remark/Size, H Final Vendor, I:P eight vendor-rate columns, Q Total Qty, R Total Cost, S Notes; hidden blocks start at T. Optional Reference Photos / Fabric Photo columns shift the tracking area. `Q4="total qty"` identifies a compatible tab. PO sees only RM rows 5..400.

## 11. What a read-only export must avoid (honoured by `rm-sheet-script-export/export_rm_seed.gs`)
Anything that mails (PO email, tracking sends, self-test), writes the sheet (site load/save, PO confirm, lock, repair, setup functions), creates files/forms/triggers, or switches D3. The export reads hidden blocks directly by slot instead.

## 12. Personal data in the sheet
Hardcoded admin emails (`LockSite.js`, `IDs.js` — not copied), `PO Track Settings` emails, `PO Master` vendor contacts, PO Log "Confirmed by". The export masks emails in structure files, never reads "Confirmed by", and exports vendor contacts only via the optional `rmx_exportPoMasterVendors`.
