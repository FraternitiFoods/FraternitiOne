/**
 * export_rm_seed.gs  —  READ-ONLY export of the RM sheet COPY  ->  JSON + photos in Google Drive
 * ===========================================================================================
 * RUN THIS ONLY IN THE COPY  "RM EXPORT COPY (do not edit)"  (owner: tech@).  NEVER in the live sheet.
 *
 * What it guarantees (read the code to verify - there are NO calls to any sheet-writing method):
 *   - It never writes to a cell, never changes the SELECT SITE dropdown (D3),
 *     never sends an email, never calls any PO / tracking / lock / import function of the sheet's own script.
 *   - It only READS ranges (getValues / getFormulas / getDataValidations) and WRITES to Google DRIVE:
 *     one folder  "rm_seed_export"  (JSON files + photos). Nothing else is created.
 *   - All function names start with  rmx_  so they cannot clash with the sheet's own script files.
 *     (This file deliberately has NO onOpen / onEdit, so it adds no menu. The ONLY trigger it ever creates is the temporary
 *     one-shot time trigger of rmx_exportAuto (below); it deletes it itself at ALL DONE / on stop / on error.)
 *
 * HOW TO RUN (in the COPY):  Extensions > Apps Script > "+" > Script > name it  export_rm_seed  > paste this file > Save.
 *   1. Select  rmx_exportUniformsOnly  in the function dropdown > Run.  (first run asks for permission: Drive + Sheets +
 *      "connect to an external service" - that last one is only used to download the in-cell photos from Google itself.)
 *      Check the Execution log + the Drive folder "rm_seed_export": you should see RM_-_Uniforms.json, .sites.json, and
 *      photos/RM_-_Uniforms/*.jpg
 *   2. Select  rmx_exportNext  > Run.  Repeat (it stops itself before the 6-minute limit and says "RUN AGAIN" or "ALL DONE").
 *   2b. FASTER: run  rmx_exportAuto  ONCE (asks one extra permission: "run when you're not here"). It then re-runs
 *      rmx_exportNext by itself every ~1 min until ALL DONE (check Executions / this log). Do NOT click Run on
 *      rmx_exportNext while auto is running. Emergency stop: run rmx_exportAutoStop.
 *   3. At the end open  manifest.json  in the Drive folder: it lists every file, row counts, warnings and the last PO number.
 *
 * Output layout (Drive folder rm_seed_export):
 *   manifest.json                    every step, row counts, warnings, last PO number, id counters, tab list
 *   Sites.json, Vendors.json, Categories.json, ID_Master.json, Locked_Orders.json, Dashboard.json   (full values)
 *   struct_<Tab>.json                headers + formulas + dropdown rules of the PO / dashboard / tracking tabs (no old PO data)
 *   po_log_summary.json              last used PO number per financial year (no PO rows are copied)
 *   RM_-_<Category>.json             catalog: items, vendor columns + rates, default vendor, totals
 *   RM_-_<Category>.sites.json       every site's Qty / Remark-Size / vendor / tracking fields (sparse: only non-empty cells)
 *   RM_-_<Category>.photos.json      row -> photo file name (+ md5 + bytes)
 *   photos/<RM_-_Category>/r<row>.<ext>
 *
 * Optional, separate (NOT part of rmx_exportNext):  rmx_exportPoMasterVendors  -> po_master_vendors.json (vendor address/GSTIN/phone/email).
 */

var RMX = {
  FOLDER: 'rm_seed_export',
  RM_PREFIX: 'RM - ',
  HDR_ROW: 4,
  FIRST_ROW: 5,
  MAX_SITES: 30,
  BUDGET_MS: 4.6 * 60 * 1000,          // stop starting new work after this (Apps Script hard limit is 6 min)
  PHOTO_STOP_MS: 4.4 * 60 * 1000,
  TRK_FIELDS: ['amount', 'linkBoq', 'linkPo', 'approvedVia', 'link', 'advGiven', 'stage', 'followUp', 'remarks'],
  FULL_TABS: ['Sites', 'Vendors', 'Categories', 'ID Master', 'Locked Orders', 'Dashboard'],
  STRUCT_TABS: ['Site Dashboard', 'Purchase Order', 'PO Tracker', 'PO Lines', 'PO Master', 'PO Item List',
    'PO Discounts', 'PO Track Settings', 'Pending & Delayed', 'Dispatch Log', 'Receiving Log', 'READ ME'],
  SKIP_TABS: ['MUM - FOH&Bar Gogia Rates', 'IND - FOH&Bar Gogia Rates', 'Size List PDF', 'BOQ Source', 'BOQ Import Report']
};

// =====================================================================================
// Public entry points (run from the editor)
// =====================================================================================

/** Step 1 of the human steps: prove sheet read + photo extraction on ONE tab. */
function rmx_exportUniformsOnly() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var man = rmx_loadManifest_(ss);
  var t0 = Date.now();
  rmx_runStep_(ss, man, { key: 'full:Sites', kind: 'full', name: 'Sites' }, t0);           // Uniforms needs the Sites list for layout detection
  var r = rmx_runStep_(ss, man, { key: 'rm:RM - Uniforms', kind: 'rm', name: 'RM - Uniforms' }, t0);
  rmx_saveManifest_(man);
  Logger.log('Uniforms: ' + JSON.stringify(r));
  Logger.log(r.status === 'done' ? 'DONE. Check Drive folder "' + RMX.FOLDER + '" (photos/RM_-_Uniforms).' : 'PARTIAL - run rmx_exportUniformsOnly again.');
}

/** Run repeatedly until it logs "ALL DONE". */
function rmx_exportNext() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var man = rmx_loadManifest_(ss);
  var t0 = Date.now();
  var queue = rmx_buildQueue_(ss);
  var ran = 0, remaining = 0;
  for (var i = 0; i < queue.length; i++) {
    var step = queue[i];
    var st = man.steps[step.key];
    if (st && st.status === 'done') continue;
    if (Date.now() - t0 > RMX.BUDGET_MS) { remaining++; continue; }
    var res = rmx_runStep_(ss, man, step, t0);
    ran++;
    rmx_saveManifest_(man);
    if (res.status !== 'done') remaining++;
  }
  man.finishedAll = remaining === 0;
  rmx_saveManifest_(man);
  Logger.log('Steps run this time: ' + ran + '. Steps still pending: ' + remaining);
  Logger.log(remaining === 0 ? 'ALL DONE. Open manifest.json in Drive folder "' + RMX.FOLDER + '" and read lastPo + warnings.' : 'RUN AGAIN (rmx_exportNext).');
  return remaining;
}

/** Run ONCE: keeps calling rmx_exportNext by itself (one-shot time triggers) until ALL DONE. */
function rmx_exportAuto() {
  PropertiesService.getScriptProperties().setProperties({ RMX_TICKS: '0', RMX_ERRS: '0' });
  rmx_autoTick();
}

/** Trigger handler (public name on purpose). Do not run by hand. */
function rmx_autoTick() {
  rmx_clearAutoTriggers_();
  var props = PropertiesService.getScriptProperties();
  var ticks = Number(props.getProperty('RMX_TICKS') || 0) + 1;
  var errs = Number(props.getProperty('RMX_ERRS') || 0);
  props.setProperty('RMX_TICKS', String(ticks));
  var remaining = -1;
  try {
    remaining = rmx_exportNext();
    errs = 0;
  } catch (e) {
    errs++;
    Logger.log('AUTO: error ' + errs + '/3: ' + e);
  }
  props.setProperty('RMX_ERRS', String(errs));
  if (remaining === 0) { Logger.log('AUTO: finished, trigger removed.'); return; }
  if (errs >= 3 || ticks >= 25) { Logger.log('AUTO: STOPPED (errors=' + errs + ', ticks=' + ticks + '). Check log, then run rmx_exportNext by hand.'); return; }
  ScriptApp.newTrigger('rmx_autoTick').timeBased().after(60 * 1000).create();
  Logger.log('AUTO: tick ' + ticks + ', next run in ~1 min.');
}

/** Emergency stop: removes the auto trigger. */
function rmx_exportAutoStop() {
  rmx_clearAutoTriggers_();
  Logger.log('AUTO: trigger removed.');
}

function rmx_clearAutoTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'rmx_autoTick') ScriptApp.deleteTrigger(t);
  });
}

/** Print a short status to the log. */
function rmx_status() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var man = rmx_loadManifest_(ss);
  var queue = rmx_buildQueue_(ss);
  queue.forEach(function (s) {
    var st = man.steps[s.key];
    Logger.log((st ? st.status : 'todo') + '  ' + s.key + (st && st.warnings && st.warnings.length ? '  warnings=' + st.warnings.length : ''));
  });
}

/** OPTIONAL: vendor contact master (address / GSTIN / phone / email) so the website's vendors can be filled. Personal-ish data: kept out of git. */
function rmx_exportPoMasterVendors() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('PO Master');
  if (!sh) { Logger.log('No PO Master tab.'); return; }
  var last = sh.getLastRow();
  var vals = last >= 1 ? sh.getRange(1, 1, last, 5).getValues() : [];     // A:E only = Vendor, Address, GSTIN, Phone, Email (G:I = site contacts, deliberately NOT read)
  rmx_writeJson_(rmx_root_(), 'po_master_vendors.json', { exportedAt: rmx_now_(), columns: 'A:E', rows: rmx_matrix_(ss, vals) });
  Logger.log('po_master_vendors.json written (' + vals.length + ' rows).');
}

// =====================================================================================
// Queue + dispatcher
// =====================================================================================

function rmx_buildQueue_(ss) {
  var q = [];
  RMX.FULL_TABS.forEach(function (n) { if (ss.getSheetByName(n)) q.push({ key: 'full:' + n, kind: 'full', name: n }); });
  q.push({ key: 'polog', kind: 'polog', name: 'PO Log' });
  RMX.STRUCT_TABS.forEach(function (n) { if (ss.getSheetByName(n)) q.push({ key: 'struct:' + n, kind: 'struct', name: n }); });
  ss.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (n.indexOf(RMX.RM_PREFIX) !== 0) return;
    if (RMX.SKIP_TABS.indexOf(n) !== -1) return;
    q.push({ key: 'rm:' + n, kind: 'rm', name: n });
  });
  return q;
}

function rmx_runStep_(ss, man, step, t0) {
  var st = man.steps[step.key] || (man.steps[step.key] = { status: 'todo', warnings: [] });
  try {
    if (step.kind === 'full') rmx_exportFull_(ss, step.name, st);
    else if (step.kind === 'struct') rmx_exportStruct_(ss, step.name, st);
    else if (step.kind === 'polog') rmx_exportPoLog_(ss, man, st);
    else if (step.kind === 'rm') rmx_exportRmTab_(ss, step.name, st, t0);
  } catch (e) {
    st.status = 'error';
    st.error = String(e && e.message ? e.message : e).substring(0, 500);
    st.warnings.push('ERROR: ' + st.error);
    Logger.log('ERROR in ' + step.key + ': ' + st.error);
  }
  return st;
}

// =====================================================================================
// Manifest
// =====================================================================================

function rmx_loadManifest_(ss) {
  var m = rmx_readJson_(rmx_root_(), 'manifest.json');
  if (!m) {
    m = {
      version: 1, spreadsheetName: ss.getName(), timeZone: ss.getSpreadsheetTimeZone(), startedAt: rmx_now_(),
      note: 'Read-only export of the COPY. No sheet cell was written.', steps: {}, tabs: [], namedRanges: [], idCounters: {}, lastPo: null, finishedAll: false
    };
  }
  m.tabs = ss.getSheets().map(function (s) { return { name: s.getName(), hidden: s.isSheetHidden(), rows: s.getLastRow(), cols: s.getLastColumn() }; });
  try { m.namedRanges = ss.getNamedRanges().map(function (n) { return { name: n.getName(), a1: n.getRange().getSheet().getName() + '!' + n.getRange().getA1Notation() }; }); } catch (e) { m.namedRanges = []; }
  try {
    var props = PropertiesService.getDocumentProperties().getProperties(), out = {};          // read-only; only ID_* counters
    Object.keys(props).forEach(function (k) { if (k.indexOf('ID_') === 0) out[k] = props[k]; });
    m.idCounters = out;
  } catch (e) {}
  m.updatedAt = rmx_now_();
  return m;
}
function rmx_saveManifest_(man) { man.updatedAt = rmx_now_(); rmx_writeJson_(rmx_root_(), 'manifest.json', man); }

// =====================================================================================
// FULL tabs (Sites, Vendors, Categories, ID Master, Locked Orders, Dashboard)
// =====================================================================================

function rmx_exportFull_(ss, name, st) {
  var sh = ss.getSheetByName(name);
  if (!sh) { st.status = 'done'; st.warnings.push('tab missing'); return; }
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  var values = lr && lc ? sh.getRange(1, 1, lr, lc).getValues() : [];
  var headRows = Math.min(lr, 8), headCols = Math.min(lc, 60);
  var formulas = headRows && headCols ? sh.getRange(1, 1, headRows, headCols).getFormulas() : [];
  var out = { tab: name, exportedAt: rmx_now_(), rows: lr, cols: lc, values: rmx_matrix_(ss, values), formulasFirstRows: rmx_maskMatrix_(formulas) };
  rmx_writeJson_(rmx_root_(), rmx_safe_(name) + '.json', out);
  st.rows = lr; st.cols = lc; st.file = rmx_safe_(name) + '.json'; st.status = 'done';
}

// =====================================================================================
// STRUCT tabs (headers, formulas, dropdown rules; never old PO data)
// =====================================================================================

function rmx_exportStruct_(ss, name, st) {
  var sh = ss.getSheetByName(name);
  if (!sh) { st.status = 'done'; st.warnings.push('tab missing'); return; }
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  var maxR = Math.min(lr, 40), maxC = Math.min(lc, 60);
  var values = maxR && maxC ? sh.getRange(1, 1, maxR, maxC).getValues() : [];
  var formulas = maxR && maxC ? sh.getRange(1, 1, maxR, maxC).getFormulas() : [];
  var rules = [];
  if (maxR && maxC) {
    var dv = sh.getRange(1, 1, maxR, maxC).getDataValidations();
    for (var r = 0; r < dv.length && rules.length < 400; r++) for (var c = 0; c < dv[r].length; c++) {
      var rule = dv[r][c]; if (!rule) continue;
      rules.push({ cell: sh.getRange(r + 1, c + 1).getA1Notation(), type: String(rule.getCriteriaType()), args: rmx_ruleArgs_(rule) });
      if (rules.length >= 400) break;
    }
  }
  var out = {
    tab: name, exportedAt: rmx_now_(), hidden: sh.isSheetHidden(), lastRow: lr, lastCol: lc,
    note: 'First ' + maxR + ' rows x ' + maxC + ' cols only. Emails are masked. This is structure for understanding behaviour, not data.',
    values: rmx_maskMatrix_(rmx_matrix_(ss, values)), formulas: rmx_maskMatrix_(formulas), dropdownRules: rules
  };
  rmx_writeJson_(rmx_root_(), 'struct_' + rmx_safe_(name) + '.json', out);
  st.rows = lr; st.cols = lc; st.file = 'struct_' + rmx_safe_(name) + '.json'; st.status = 'done';
}

function rmx_ruleArgs_(rule) {
  var out = [];
  try {
    rule.getCriteriaValues().forEach(function (v) {
      if (v && typeof v.getA1Notation === 'function') out.push({ range: v.getSheet().getName() + '!' + v.getA1Notation() });
      else if (Array.isArray(v)) out.push(v.map(String));
      else out.push(v === null || v === undefined ? null : (typeof v === 'object' ? String(v) : v));
    });
  } catch (e) {}
  return out;
}

// =====================================================================================
// PO Log -> only the LAST USED PO NUMBER (no PO rows are copied; "Confirmed by" is never read)
// =====================================================================================

function rmx_exportPoLog_(ss, man, st) {
  var sh = ss.getSheetByName('PO Log');
  if (!sh) { st.status = 'done'; st.warnings.push('No PO Log tab - last PO number unknown, ask the sheet owner.'); man.lastPo = null; return; }
  var lr = sh.getLastRow();
  var colA = lr >= 2 ? sh.getRange(2, 1, lr - 1, 1).getValues() : [];       // column A only (PO No)
  var maxByFy = {}, count = 0, lastRowNo = '', re = /^FF\/PO\/(\d{2}-\d{2})\/(\d+)\s*$/;
  colA.forEach(function (r) {
    var t = String(r[0]).trim(); if (!t) return;
    count++; lastRowNo = t;
    var m = re.exec(t); if (!m) return;
    var n = parseInt(m[2], 10);
    if (!maxByFy[m[1]] || n > maxByFy[m[1]]) maxByFy[m[1]] = n;
  });
  var fys = Object.keys(maxByFy).sort();
  var latestFy = fys.length ? fys[fys.length - 1] : null;
  var out = {
    exportedAt: rmx_now_(), poRowCount: count, maxSerialByFinancialYear: maxByFy,
    latestFinancialYear: latestFy, lastPoNumberByMax: latestFy ? 'FF/PO/' + latestFy + '/' + ('0000' + maxByFy[latestFy]).slice(-4) : null,
    lastRowPoNumber: lastRowNo || null,
    note: 'Human must CONFIRM this number. PO numbering on the website continues after it.'
  };
  rmx_writeJson_(rmx_root_(), 'po_log_summary.json', out);
  man.lastPo = out;
  st.rows = count; st.file = 'po_log_summary.json'; st.status = 'done';
  if (!latestFy) st.warnings.push('No FF/PO/<fy>/<n> number found in PO Log column A.');
}

// =====================================================================================
// RM category tab
// =====================================================================================

function rmx_exportRmTab_(ss, name, st, t0) {
  var sh = ss.getSheetByName(name);
  if (!sh) { st.status = 'done'; st.warnings.push('tab missing'); return; }
  var root = rmx_root_(), base = rmx_safe_(name);

  if (!st.dataDone) {
    var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
    var siteNames = rmx_siteNames_(ss);
    var L = rmx_layout_(sh, siteNames, st.warnings);
    var nRows = Math.max(0, lastRow - RMX.FIRST_ROW + 1);
    var data = nRows ? sh.getRange(RMX.FIRST_ROW, 1, nRows, lastCol).getValues() : [];

    // vendor header names (resolved values of the I4:P4 formulas)
    var vendorCols = [];
    for (var c = L.vendorFirstCol; c <= L.vendorLastCol; c++) {
      var vn = rmx_clean_(L.r4[c - 1]);
      if (vn) vendorCols.push({ col: c, name: vn });
    }
    var dupV = {}; vendorCols.forEach(function (v) { dupV[v.name] = (dupV[v.name] || 0) + 1; });
    Object.keys(dupV).forEach(function (k) { if (dupV[k] > 1) st.warnings.push('Duplicate vendor column name "' + k + '"'); });

    var items = [], itemRows = [];
    for (var i = 0; i < data.length; i++) {
      var row = data[i], name_ = rmx_clean_(row[L.itemCol - 1]);
      if (!name_) continue;
      var rates = {};
      vendorCols.forEach(function (v) { var x = row[v.col - 1]; rates[v.name] = (x === '' || x === null || x === undefined) ? null : rmx_cell_(ss, x); });
      var defVendor = L.fvReady ? rmx_clean_(row[L.fvCol - 1 + RMX.MAX_SITES]) : '';
      items.push({
        row: RMX.FIRST_ROW + i,
        sno: rmx_cell_(ss, row[0]),
        name: name_,
        notes: rmx_clean_(row[L.notesCol - 1]),
        rates: rates,
        defaultVendor: defVendor || null,
        visibleVendorSelectedSite: rmx_clean_(row[L.vendorVisCol - 1]) || null,
        visibleFinalRateSelectedSite: rmx_cell_(ss, row[L.rateCol - 1]),
        totalQty: rmx_cell_(ss, row[L.totalQtyCol - 1]),
        totalCost: rmx_cell_(ss, row[L.totalCostCol - 1])
      });
      itemRows.push(RMX.FIRST_ROW + i);
    }
    var seen = {}, dupItem = 0;
    items.forEach(function (it) { var k = it.name.toLowerCase(); if (seen[k]) dupItem++; seen[k] = 1; });
    if (dupItem) st.warnings.push(dupItem + ' duplicate item name(s) in this tab (kept, identified by row).');

    // per-site sparse data (every site, every block)
    var siteOut = [];
    for (var s = 0; s < RMX.MAX_SITES; s++) {
      var sn = L.slotNames[s];
      if (!sn) continue;
      var rec = { slot: s + 1, name: sn, qty: {}, remark: {}, vendor: {}, tracking: {} };
      L.trkLabels.forEach(function (lb) { rec.tracking[lb] = {}; });
      for (var j = 0; j < data.length; j++) {
        var rw = data[j], r1 = RMX.FIRST_ROW + j;
        if (!rmx_clean_(rw[L.itemCol - 1])) continue;
        var q = rw[L.qtyBlock - 1 + s]; if (!rmx_empty_(q)) rec.qty[r1] = rmx_cell_(ss, q);
        var rm = rw[L.remBlock - 1 + s]; if (!rmx_empty_(rm)) rec.remark[r1] = rmx_cell_(ss, rm);
        if (L.fvReady) { var fv = rw[L.fvCol - 1 + s]; if (!rmx_empty_(fv)) rec.vendor[r1] = rmx_clean_(fv); }
        L.trkBlocks.forEach(function (b, bi) {
          var tv = rw[b - 1 + s]; if (!rmx_empty_(tv)) rec.tracking[L.trkLabels[bi]][r1] = rmx_cell_(ss, tv);
        });
      }
      siteOut.push(rec);
    }

    var main = {
      tab: name, category: name.substring(RMX.RM_PREFIX.length), exportedAt: rmx_now_(),
      selectedSiteOnScreen: rmx_clean_(sh.getRange(3, 4).getValue()),
      layout: { totalQtyCol: L.totalQtyCol, notesCol: L.notesCol, vendorFirstCol: L.vendorFirstCol, vendorLastCol: L.vendorLastCol,
        qtyBlockCol: L.qtyBlock, remarkBlockCol: L.remBlock, trackingBlockCols: L.trkBlocks, trackingLabels: L.trkLabels,
        finalVendorBlockCol: L.fvReady ? L.fvCol : null, fabricBlockCol: L.fabCol || null, hasReferencePhotosColumn: L.hasRefPhotos },
      vendors: vendorCols.map(function (v) { return v.name; }), items: items
    };
    rmx_writeJson_(root, base + '.json', main);
    rmx_writeJson_(root, base + '.sites.json', { tab: name, exportedAt: rmx_now_(), note: 'Sparse: only non-empty cells. Keys are sheet row numbers (match items[].row).', sites: siteOut });
    st.rows = items.length; st.sites = siteOut.length; st.vendors = vendorCols.length;
    st.itemRows = itemRows; st.dataDone = true; st.file = base + '.json';
    if (L.hasRefPhotos) st.warnings.push('Tab has a "Reference Photos" column - NOT exported (only column B photos). Tell me if you need it.');
    if (!L.fvReady) st.warnings.push('Per-site Final Vendor block not ready on this tab: only the visible vendor (H) is available.');
  }

  // ---- photos (resumable) ----
  if (!st.photosDone) rmx_exportPhotos_(sh, root, base, name, st, t0);
  st.status = (st.dataDone && st.photosDone) ? 'done' : 'partial';
}

// ---- photo extraction: column B in-cell image -> CellImage.getContentUrl() fetched with the script's own OAuth token ----
function rmx_exportPhotos_(sh, root, base, name, st, t0) {
  var stateName = 'state_' + base + '.json';
  var state = rmx_readJson_(root, stateName) || { done: {}, none: [], failed: {} };
  var photosFolder = rmx_sub_(rmx_sub_(root, 'photos'), base);
  var rows = st.itemRows || [];
  if (!rows.length) { st.photosDone = true; st.photoCount = 0; return; }
  var first = rows[0], last = rows[rows.length - 1];
  var colB = sh.getRange(first, 2, last - first + 1, 1).getValues();
  var token = ScriptApp.getOAuthToken(), saved = 0, sinceSave = 0, stopped = false;

  for (var k = 0; k < rows.length; k++) {
    var r = rows[k];
    if (state.done[r] || state.none.indexOf(r) !== -1) continue;
    if (Date.now() - t0 > RMX.PHOTO_STOP_MS) { stopped = true; break; }
    var v = colB[r - first][0];
    var isImg = v !== null && typeof v === 'object' && typeof v.getContentUrl === 'function';
    if (!isImg) {
      if (typeof v === 'string' && /^https?:\/\//i.test(v)) state.done[r] = { url: v, file: null };
      else state.none.push(r);
      continue;
    }
    try {
      var resp = null;
      for (var a = 0; a < 3; a++) {
        resp = UrlFetchApp.fetch(v.getContentUrl(), { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
        var code = resp.getResponseCode();
        if (code === 200) break;
        if (code !== 429 && code < 500) break;
        Utilities.sleep(2500 * (a + 1));
      }
      if (resp.getResponseCode() !== 200) { state.failed[r] = 'HTTP ' + resp.getResponseCode(); continue; }
      var blob = resp.getBlob(), ct = String(blob.getContentType() || ''), ext = ct.indexOf('png') !== -1 ? 'png' : ct.indexOf('gif') !== -1 ? 'gif' : ct.indexOf('webp') !== -1 ? 'webp' : 'jpg';
      var bytes = blob.getBytes(), fname = 'r' + r + '.' + ext;
      var ex = photosFolder.getFilesByName(fname);
      if (!ex.hasNext()) photosFolder.createFile(blob.setName(fname));
      state.done[r] = { file: 'photos/' + base + '/' + fname, bytes: bytes.length, contentType: ct, md5: rmx_md5_(bytes) };
      delete state.failed[r];
      saved++; sinceSave++;
      if (sinceSave >= 15) { rmx_writeJson_(root, stateName, state); sinceSave = 0; }
    } catch (e) {
      state.failed[r] = String(e && e.message ? e.message : e).substring(0, 200);
    }
  }
  rmx_writeJson_(root, stateName, state);

  var doneCount = Object.keys(state.done).length, failedCount = Object.keys(state.failed).length;
  st.photoCount = doneCount; st.photosNoImage = state.none.length; st.photosFailed = failedCount;
  var pending = rows.filter(function (r) { return !state.done[r] && state.none.indexOf(r) === -1; }).length;
  if (!stopped && pending === failedCount) {
    st.photosDone = true;                                           // finished (failed rows stay listed as warnings)
    rmx_writeJson_(root, base + '.photos.json', { tab: name, exportedAt: rmx_now_(), photos: state.done, rowsWithoutPhoto: state.none, failed: state.failed });
    if (failedCount) st.warnings.push(failedCount + ' photo(s) failed to download: rows ' + Object.keys(state.failed).join(','));
    if (!doneCount && rows.length) st.warnings.push('NO photos were extracted from this tab (' + state.none.length + ' rows had no in-cell image). If you expect photos here, tell me before continuing.');
  }
}

// =====================================================================================
// Layout detection (by header / marker text, not fixed positions - fixed values are only fallbacks, with a warning)
// =====================================================================================

function rmx_layout_(sh, siteNames, warnings) {
  var lastCol = sh.getLastColumn();
  var r2 = sh.getRange(2, 1, 1, lastCol).getValues()[0];
  var r3 = sh.getRange(3, 1, 1, lastCol).getValues()[0];
  var r4 = sh.getRange(RMX.HDR_ROW, 1, 1, lastCol).getValues()[0];
  var L = { r4: r4, itemCol: 3, rateCol: 4, qtyVisCol: 5, remVisCol: 7, vendorVisCol: 8, vendorFirstCol: 9 };

  L.totalQtyCol = rmx_findCol_(r4, function (v) { return rmx_clean_(v).toLowerCase() === 'total qty'; });
  if (!L.totalQtyCol) { L.totalQtyCol = 17; warnings.push('Header "Total Qty" not found in row 4 - assumed column Q.'); }
  L.totalCostCol = L.totalQtyCol + 1;
  L.notesCol = L.totalQtyCol + 2;
  L.vendorLastCol = L.totalQtyCol - 1;

  if (rmx_clean_(r4[L.itemCol - 1]).toLowerCase().indexOf('item') === -1) warnings.push('C4 header is "' + rmx_clean_(r4[2]) + '" (expected Item/Description).');
  if (rmx_clean_(r4[L.vendorVisCol - 1]).toLowerCase() !== 'final vendor') warnings.push('H4 header is "' + rmx_clean_(r4[7]) + '" (expected Final Vendor).');
  if (rmx_clean_(r4[L.rateCol - 1]).toLowerCase().indexOf('final rate') !== 0) warnings.push('D4 header is "' + rmx_clean_(r4[3]) + '" (expected FINAL RATE).');
  if (rmx_clean_(r4[L.notesCol - 1]).toLowerCase() !== 'notes') warnings.push('Column after Total Cost is "' + rmx_clean_(r4[L.notesCol - 1]) + '" (expected Notes).');

  // markers in row 3
  L.fvCol = rmx_findCol_(r3, function (v) { return String(v).indexOf('FINAL VENDOR BLOCK') === 0; });
  L.fvReady = !!(L.fvCol && String(r2[L.fvCol - 1]) === 'FV READY');
  L.fabCol = rmx_findCol_(r3, function (v) { return String(v).indexOf('FABRIC PHOTO BLOCK') === 0; });
  L.hasRefPhotos = rmx_findCol_(r4, function (v) { return rmx_clean_(v) === 'Reference Photos'; }) > 0;

  // site-slot blocks: columns after Notes whose row-4 text equals the first site's name
  var firstSite = '';
  for (var i = 0; i < siteNames.length; i++) if (siteNames[i]) { firstSite = siteNames[i]; break; }
  var blocks = [];
  if (firstSite) {
    for (var c = L.notesCol + 1; c <= lastCol; c++) {
      if (rmx_clean_(r4[c - 1]).toLowerCase() === firstSite.toLowerCase() && c !== L.fvCol && c !== L.fabCol) blocks.push(c);
    }
  }
  if (blocks.length < 2) {
    warnings.push('Could not detect site blocks from the first site name "' + firstSite + '" - falling back to T (20) and AX (50).');
    blocks = [20, 50];
  }
  L.qtyBlock = blocks[0]; L.remBlock = blocks[1];
  L.trkBlocks = blocks.slice(2);
  if (L.trkBlocks.length === RMX.TRK_FIELDS.length) L.trkLabels = RMX.TRK_FIELDS.slice();
  else {
    if (L.trkBlocks.length) warnings.push('Found ' + L.trkBlocks.length + ' tracking block(s), expected ' + RMX.TRK_FIELDS.length + '; labelled trk1..trkN (order = sheet order).');
    L.trkLabels = L.trkBlocks.map(function (b, i) { return 'trk' + (i + 1); });
  }

  // slot names come from the Qty block's own row-4 headers; compare with the Sites tab and warn on drift
  L.slotNames = [];
  for (var s = 0; s < RMX.MAX_SITES; s++) {
    var nm = rmx_clean_(r4[L.qtyBlock - 1 + s]);
    L.slotNames.push(nm);
    var expected = siteNames[s] || '';
    if (nm !== expected && (nm || expected)) warnings.push('Slot ' + (s + 1) + ': tab header "' + nm + '" differs from Sites tab "' + expected + '".');
  }
  return L;
}

function rmx_siteNames_(ss) {
  var sh = ss.getSheetByName('Sites'), out = [];
  if (!sh) return out;
  var vals = sh.getRange(5, 2, RMX.MAX_SITES, 1).getValues();       // B5:B34 = the 30 site slots (Code.js SITES_FIRST/SITES_COL)
  vals.forEach(function (r) { out.push(rmx_clean_(r[0])); });
  return out;
}

// =====================================================================================
// Helpers
// =====================================================================================

function rmx_findCol_(arr, pred) { for (var i = 0; i < arr.length; i++) if (pred(arr[i])) return i + 1; return 0; }
function rmx_clean_(v) { return String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim(); }
function rmx_empty_(v) { return v === '' || v === null || v === undefined; }
function rmx_safe_(name) { return String(name).replace(/[^A-Za-z0-9._-]+/g, '_'); }
function rmx_now_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function rmx_md5_(bytes) { return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes).map(function (b) { var x = (b < 0 ? b + 256 : b).toString(16); return x.length < 2 ? '0' + x : x; }).join(''); }

function rmx_cell_(ss, v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    var tz = ss.getSpreadsheetTimeZone();
    var hms = Utilities.formatDate(v, tz, 'HH:mm:ss');
    return Utilities.formatDate(v, tz, hms === '00:00:00' ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss");
  }
  if (typeof v === 'object') return typeof v.getContentUrl === 'function' ? '[image]' : String(v);
  return v;
}
function rmx_matrix_(ss, m) { return m.map(function (row) { return row.map(function (v) { return rmx_cell_(ss, v); }); }); }
function rmx_maskMatrix_(m) { return m.map(function (row) { return row.map(function (v) { return typeof v === 'string' ? rmx_maskEmail_(v) : v; }); }); }
function rmx_maskEmail_(s) { return s.replace(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g, '<email-masked>'); }

// ---- Drive ----
function rmx_root_() {
  var it = DriveApp.getFoldersByName(RMX.FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(RMX.FOLDER);
}
function rmx_sub_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function rmx_writeJson_(folder, name, obj) {
  var text = JSON.stringify(obj), it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text);
  else folder.createFile(name, text, 'application/json');
}
function rmx_readJson_(folder, name) {
  var it = folder.getFilesByName(name);
  if (!it.hasNext()) return null;
  try { return JSON.parse(it.next().getBlob().getDataAsString()); } catch (e) { return null; }
}
