/**
 * Fraterniti One -> attendance record in this Google Sheet.
 * Receives the JSON that /api/cron/attendance-sheet POSTs every ~10 minutes.
 *
 * THIS SHEET IS THE PERMANENT RECORD. Nothing the app sends can delete or shrink it:
 *   "Archive"      one row per supervisor per day. New rows are appended; a row can still be corrected for 2 days
 *                  (admin review), after that it is FROZEN and the app can never overwrite it again.
 *   "Data_Months"  one row per supervisor per month (P/L/A codes). Only the current and previous month can change.
 *   "Today"        live view only, overwritten every push (NOT a record; the Archive has the day's rows).
 * "Month View" (dropdown + calendar grid) and "Legend" are built by setup() and only read Data_Months.
 * If the app's database is ever lost, an empty push changes nothing here.
 * Do not type in Today / Data_Months / Archive. Do your own work in other tabs.
 *
 * A copy of the whole sheet is saved to Drive every Monday (weeklyBackup, newest 8 kept).
 * Setup: see docs/attendance-sheet-setup.md.
 */

// Any long random string (32+ chars). The SAME value goes in the app's SHEET_WEBHOOK_SECRET.
var SECRET = "PASTE-A-LONG-RANDOM-STRING-HERE";

var TODAY = "Today";
var DATA = "Data_Months";
var ARCHIVE = "Archive";
var VIEW = "Month View";
var LEGEND = "Legend";

var TODAY_HEADERS = ["Supervisor", "Site", "Status", "Check-in", "Check-out", "Hours", "Late", "Flags", "Review"];
var TODAY_FIRST_ROW = 5;
var DATA_COLS = 38; // Month, Supervisor, Sites, days 1-31, Present, Late, Absent, To review
var ARCHIVE_HEADERS = ["Date", "Supervisor", "Site", "Status", "Check-in", "Check-out", "Hours", "Late", "Flags", "Review", "Last synced (IST)"];
var ARCHIVE_WIDTH = 10; // columns the app sends (Date .. Review); the 11th is stamped here
var CORRECTION_DAYS = 2; // an Archive row can be corrected this many days back, then it is frozen
var BACKUP_PREFIX = "Attendance backup ";
var BACKUPS_TO_KEEP = 8;

// ---------------------------------------------------------------------------------------------
// Pure helpers (no Google services): unit-tested in src/lib/attendance/sheet-receiver.test.ts
// ---------------------------------------------------------------------------------------------

/** Row -> array of exactly `width` strings. */
function normRow_(row, width) {
  var out = [];
  for (var i = 0; i < width; i++) out.push(row[i] === undefined || row[i] === null ? "" : String(row[i]));
  return out;
}

/** "YYYY-MM-DD" shifted by `days` (negative = earlier). */
function shiftDateKey_(key, days) {
  var p = key.split("-");
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days));
  return d.toISOString().slice(0, 10);
}

/** Oldest Archive date that can still be corrected. */
function archiveWindowStart_(todayKey) {
  return shiftDateKey_(todayKey, -CORRECTION_DAYS);
}

/** "YYYY-MM" of the month before todayKey's month. */
function prevMonthKey_(todayKey) {
  var p = todayKey.split("-");
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 2, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * Drops malformed rows: wrong shape, first column not matching `firstRe`, first column after `maxFirst`
 * (a buggy sender cannot create future rows), or an empty supervisor name (column 2).
 */
function cleanRows_(rows, width, firstRe, maxFirst) {
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    if (!Array.isArray(rows[i])) continue;
    var row = normRow_(rows[i], width);
    if (!firstRe.test(row[0]) || row[0] > maxFirst || !row[1]) continue;
    out.push(row);
  }
  return out;
}

/**
 * The whole "never lose a record" rule in one place. Returns what to write; NEVER anything to delete.
 *   existing  rows already in the sheet (arrays of strings)
 *   incoming  rows from the app (arrays of strings)
 *   keyCols   column indexes that identify a row
 *   canUpdate(incomingRow) -> true while the row may still be corrected
 * Unknown key -> appended. Known key -> updated only if canUpdate(row) and something actually changed. Otherwise untouched.
 * The same key twice in `incoming`: the last one wins.
 */
function mergeKeyed_(existing, incoming, keyCols, canUpdate) {
  function keyOf(row) {
    return keyCols.map(function (c) { return String(row[c]); }).join("|");
  }
  var index = {};
  for (var i = 0; i < existing.length; i++) {
    var k = keyOf(existing[i]);
    if (!(k in index)) index[k] = i; // duplicates in the sheet: the first one is "the" row
  }
  var last = {};
  var order = [];
  for (var j = 0; j < incoming.length; j++) {
    var ik = keyOf(incoming[j]);
    if (!(ik in last)) order.push(ik);
    last[ik] = incoming[j];
  }
  var updates = [];
  var appends = [];
  var frozen = 0;
  for (var n = 0; n < order.length; n++) {
    var row = last[order[n]];
    if (!(order[n] in index)) {
      appends.push(row);
      continue;
    }
    var pos = index[order[n]];
    if (!canUpdate(row)) {
      frozen++;
      continue;
    }
    var same = true;
    for (var c = 0; c < row.length; c++) if (String(existing[pos][c]) !== row[c]) { same = false; break; }
    if (!same) updates.push({ index: pos, row: row });
  }
  return { updates: updates, appends: appends, frozen: frozen };
}

// ---------------------------------------------------------------------------------------------
// Web app
// ---------------------------------------------------------------------------------------------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function istTodayKey_() {
  return Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd");
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: "bad json" });
  }
  if (!body || body.secret !== SECRET || SECRET.indexOf("PASTE-") === 0) return json_({ ok: false, error: "unauthorized" });
  if (!Array.isArray(body.today) || !Array.isArray(body.months)) return json_({ ok: false, error: "bad payload" });
  var archiveIn = Array.isArray(body.archive) ? body.archive : [];

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: "busy" });
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var today = ss.getSheetByName(TODAY);
    var data = ss.getSheetByName(DATA);
    var archive = ss.getSheetByName(ARCHIVE);
    if (!today || !data || !archive) return json_({ ok: false, error: "run setup() first" });

    var todayKey = istTodayKey_();
    var stamp = String(body.asOf || "");

    // Records first, so a failure in the view below can never cost a record.
    var windowStart = archiveWindowStart_(todayKey);
    var a = upsert_(archive, ARCHIVE_HEADERS.length, [0, 1, 2], cleanRows_(archiveIn, ARCHIVE_WIDTH, /^\d{4}-\d{2}-\d{2}$/, todayKey), function (r) { return r[0] >= windowStart; }, stamp);
    var prevMonth = prevMonthKey_(todayKey);
    var m = upsert_(data, DATA_COLS, [0, 1], cleanRows_(body.months, DATA_COLS, /^\d{4}-\d{2}$/, todayKey.slice(0, 7)), function (r) { return r[0] >= prevMonth; }, null);

    // Live view only (NOT a record): overwritten every push.
    today.getRange("B2").setNumberFormat("@").setValue(stamp);
    writeView_(today, TODAY_FIRST_ROW, TODAY_HEADERS.length, body.today);

    return json_({ ok: true, today: body.today.length, archive: a, months: m });
  } finally {
    lock.releaseLock();
  }
}

/** Applies mergeKeyed_ to a sheet: updates single rows, appends new ones at the bottom. Never clears or deletes. */
function upsert_(sheet, cols, keyCols, incoming, canUpdate, stamp) {
  var n = Math.max(0, sheet.getLastRow() - 1);
  var existing = n ? sheet.getRange(2, 1, n, cols).getValues().map(function (r) { return normRow_(r, cols); }) : [];
  var plan = mergeKeyed_(existing, incoming, keyCols, canUpdate);

  function full(row) {
    return stamp === null ? normRow_(row, cols) : normRow_(row, cols - 1).concat([stamp]);
  }
  plan.updates.forEach(function (u) {
    sheet.getRange(u.index + 2, 1, 1, cols).setNumberFormat("@").setValues([full(u.row)]);
  });
  if (plan.appends.length) {
    var firstRow = n + 2;
    var need = firstRow + plan.appends.length - 1;
    if (sheet.getMaxRows() < need) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
    var range = sheet.getRange(firstRow, 1, plan.appends.length, cols);
    range.setNumberFormat("@");
    range.setValues(plan.appends.map(full));
  }
  return { appended: plan.appends.length, updated: plan.updates.length, frozen: plan.frozen };
}

/** For the Today view ONLY: clears from firstRow down, then writes rows as plain text (never read as a formula). */
function writeView_(sheet, firstRow, cols, rows) {
  var needed = firstRow + rows.length;
  if (sheet.getMaxRows() < needed) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
  sheet.getRange(firstRow, 1, sheet.getMaxRows() - firstRow + 1, cols).clearContent();
  if (rows.length === 0) return;
  var range = sheet.getRange(firstRow, 1, rows.length, cols);
  range.setNumberFormat("@");
  range.setValues(rows.map(function (r) { return normRow_(r, cols); }));
}

// ---------------------------------------------------------------------------------------------
// Weekly backup: a copy of the whole sheet in Drive. Only ever trashes OLD BACKUP COPIES, never this sheet.
// ---------------------------------------------------------------------------------------------

function weeklyBackup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stamp = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd");
  DriveApp.getFileById(ss.getId()).makeCopy(BACKUP_PREFIX + stamp);

  var copies = [];
  var it = DriveApp.searchFiles("title contains '" + BACKUP_PREFIX + "' and trashed = false and mimeType = 'application/vnd.google-apps.spreadsheet'");
  while (it.hasNext()) {
    var f = it.next();
    if (f.getId() !== ss.getId() && f.getName().indexOf(BACKUP_PREFIX) === 0) copies.push(f);
  }
  copies.sort(function (x, y) { return y.getDateCreated().getTime() - x.getDateCreated().getTime(); });
  for (var i = BACKUPS_TO_KEEP; i < copies.length; i++) copies[i].setTrashed(true);
}

// ---------------------------------------------------------------------------------------------
// One-time layout. Run from the editor (Run > setup). Safe to run again: it rebuilds layout only, never touches records.
// ---------------------------------------------------------------------------------------------

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  function tab(name) { return ss.getSheetByName(name) || ss.insertSheet(name); }

  // --- Today (live view)
  var today = tab(TODAY);
  today.getRange("A1").setValue("Attendance - Today (live view from Fraterniti One; the permanent record is the Archive tab)").setFontWeight("bold").setFontSize(14);
  today.getRange("A2").setValue("Last updated (IST):");
  today.getRange("A3").setValue("Refreshes about every 10 minutes between 08:30 and 20:30 IST. Do not type here; it gets overwritten.").setFontColor("#666666");
  today.getRange(4, 1, 1, TODAY_HEADERS.length).setValues([TODAY_HEADERS]).setFontWeight("bold").setBackground("#e8eaed");
  today.setFrozenRows(4);

  // --- Archive (permanent record, append-only)
  var archive = tab(ARCHIVE);
  archive.getRange(1, 1, archive.getMaxRows(), ARCHIVE_HEADERS.length).setNumberFormat("@");
  archive.getRange(1, 1, 1, ARCHIVE_HEADERS.length).setValues([ARCHIVE_HEADERS]).setFontWeight("bold").setBackground("#e8eaed");
  archive.setFrozenRows(1);
  if (archive.getProtections(SpreadsheetApp.ProtectionType.SHEET).length === 0) {
    var protection = archive.protect().setDescription("Attendance record: only the sync script writes here");
    try {
      var me = Session.getEffectiveUser().getEmail();
      protection.removeEditors(protection.getEditors().filter(function (u) { return u.getEmail() !== me; }));
      if (protection.canDomainEdit()) protection.setDomainEdit(false);
    } catch (err) {
      protection.setWarningOnly(true); // could not restrict editors: at least warn before any manual edit
    }
  }

  // --- Data_Months (month codes per supervisor; current + previous month can change, older months are frozen)
  var data = tab(DATA);
  var head = ["Month", "Supervisor", "Sites"];
  for (var d = 1; d <= 31; d++) head.push(String(d));
  head = head.concat(["Present days", "Late", "Absent", "To review"]);
  data.getRange(1, 1, 1, DATA_COLS).setNumberFormat("@").setValues([head]).setFontWeight("bold").setBackground("#e8eaed");
  data.setFrozenRows(1);

  // --- Legend (also holds the month list that feeds the dropdown)
  var legend = tab(LEGEND);
  legend.clear();
  legend.getRange("A1:B1").setValues([["Code", "Meaning"]]).setFontWeight("bold");
  legend.getRange("A2:B10").setNumberFormat("@").setValues([
    ["P", "Present (full day)"],
    ["L", "Present, came late"],
    ["H", "Half day"],
    ["S", "Short (under half day)"],
    ["A", "Absent"],
    ["N", "No check out (needs review)"],
    ["R", "Rejected by Admin"],
    ["…", "Day in progress"],
    ["–", "Sunday / holiday, no work"]
  ]);
  legend.getRange("D1").setValue("Months (feeds the dropdown)").setFontWeight("bold");
  legend.getRange("D2").setFormula('=IFERROR(SORT(UNIQUE(FILTER(Data_Months!A2:A, Data_Months!A2:A<>"")), 1, FALSE), "")');

  // --- Month View
  var view = tab(VIEW);
  view.clear();
  view.clearConditionalFormatRules();
  view.getRange("A1").setValue("Month:").setFontWeight("bold");
  var picker = view.getRange("B1");
  picker.clearDataValidations(); // clear() does not remove an old dropdown rule, which would reject the value below
  picker.setNumberFormat("@").setBackground("#fff8e1").setFontWeight("bold");
  picker.setValue(Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM"));
  picker.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(legend.getRange("D2:D"), true).setAllowInvalid(false).build());
  view.getRange("C1").setValue("<- pick a month. Read-only copy of Fraterniti One; older months are kept for good.").setFontColor("#666666");
  view.getRange("A2").setValue("Last updated (IST):");
  view.getRange("B2").setFormula("=Today!B2");

  // Weekday row (row 3) and day-number row (row 4); weekday blank past month end.
  var dayHead = ["Supervisor", "Site"];
  for (var i = 1; i <= 31; i++) dayHead.push(i);
  dayHead = dayHead.concat(["Present days", "Late", "Absent", "To review"]);
  view.getRange(4, 1, 1, dayHead.length).setValues([dayHead]).setFontWeight("bold").setBackground("#e8eaed").setHorizontalAlignment("center");
  for (var c = 1; c <= 31; c++) {
    view.getRange(3, 2 + c).setFormula(
      '=IFERROR(IF(' + c + '<=DAY(EOMONTH(DATEVALUE($B$1&"-01"),0)),TEXT(DATE(VALUE(LEFT($B$1,4)),VALUE(RIGHT($B$1,2)),' + c + '),"ddd"),""),"")'
    );
  }
  view.getRange(3, 3, 1, 31).setFontColor("#666666").setHorizontalAlignment("center").setFontSize(9);
  view.getRange("A5").setFormula('=IFERROR(FILTER({Data_Months!B2:C, Data_Months!D2:AL}, Data_Months!A2:A=$B$1), "No data for this month")');
  view.getRange("C5:AG").setHorizontalAlignment("center");
  view.setFrozenRows(4);
  view.setFrozenColumns(2);
  view.setColumnWidth(1, 160);
  view.setColumnWidth(2, 140);
  view.setColumnWidths(3, 31, 34);

  // Colour the codes.
  var grid = view.getRange("C5:AG200");
  var rules = [];
  [["P", "#c8e6c9"], ["L", "#ffe082"], ["H", "#fff59d"], ["S", "#ffcc80"], ["A", "#ef9a9a"], ["N", "#ce93d8"], ["R", "#e57373"], ["–", "#eeeeee"]].forEach(function (p) {
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(p[0]).setBackground(p[1]).setRanges([grid]).build());
  });
  view.setConditionalFormatRules(rules);

  // --- Weekly backup trigger (Mondays ~03:00 IST). Replace ours, never someone else's.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "weeklyBackup") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("weeklyBackup").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).inTimezone("Asia/Kolkata").create();

  ss.setActiveSheet(view);
  ss.toast("Setup done (Archive + weekly backup ready). Now: Deploy > Manage deployments > Edit > New version.", "Attendance", 10); // toast, not alert: an alert blocks the run until someone clicks OK
}
