/**
 * Fraterniti One -> attendance record in this Google Sheet, and the clock for the attendance emails.
 *
 * What you see: "Today" (live view), "Month" (pick a month, colour calendar), "All Records" (one row per person per day).
 * "Data_Months" and "Legend" are hidden helpers that feed "Month".
 *
 * THIS SHEET IS THE PERMANENT RECORD. Nothing the app sends can delete or shrink it:
 *   "All Records"  New rows are appended; a row can still be corrected for 2 days (admin review), after that it is FROZEN
 *                  and the app can never overwrite it again.
 *   "Data_Months"  one row per supervisor per month (P/L/A codes). Only the current and previous month can change.
 *   "Today"        live view only, overwritten every push (NOT a record).
 * If the app's database is ever lost, an empty push changes nothing here.
 * Do not type in these tabs. Do your own work in other tabs.
 *
 * tick() runs every 5 minutes but calls the site only once per hour (06:00-23:00 IST). The site then sends the emails that are
 * due and pushes fresh data back into doPost() below. If a call fails, tick() tries again 5 minutes later.
 * A copy of the whole sheet is saved to Drive every Monday (weeklyBackup, newest 8 kept).
 * Setup: see docs/attendance-sheet-setup.md.
 */

// Any long random string (32+ chars). The SAME value goes in the app's SHEET_WEBHOOK_SECRET.
var SECRET = "PASTE-A-LONG-RANDOM-STRING-HERE";

// false = the supervisors' sheet (the usual one). true = the separate sheet for company (office) employees:
// other column names, leave codes, and no clock of its own (the supervisors' sheet already calls the site every hour for both).
var COMPANY_SHEET = false;
var PERSON = COMPANY_SHEET ? "Employee" : "Supervisor";
var PLACE = COMPANY_SHEET ? "Office" : "Site";

var SITE_URL = "https://fraterniti.one";
var TICK_FROM_HOUR = 6;
var TICK_TO_HOUR = 23;

var TODAY = "Today";
var DATA = "Data_Months";
var ARCHIVE = "All Records";
var VIEW = "Month";
var LEGEND = "Legend";

var TODAY_HEADERS = [PERSON, PLACE, "In", "Out", "Hours", "Status", "Notes", "At " + PLACE.toLowerCase(), "Other places", "Away", "No signal", "Where"];
var TODAY_FIRST_ROW = 5;
var DATA_COLS = 38; // Month, Supervisor, Sites, days 1-31, Present, Late, Absent, Needs checking
var ARCHIVE_HEADERS = ["Date"].concat(TODAY_HEADERS);
var CORRECTION_DAYS = 2; // an All Records row can be corrected this many days back, then it is frozen
var BACKUP_PREFIX = COMPANY_SHEET ? "Company attendance backup " : "Attendance backup "; // must differ: each sheet trashes its own old copies by this name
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

/** Oldest All Records date that can still be corrected. */
function archiveWindowStart_(todayKey) {
  return shiftDateKey_(todayKey, -CORRECTION_DAYS);
}

/** "YYYY-MM" of the month before todayKey's month. */
function prevMonthKey_(todayKey) {
  var p = todayKey.split("-");
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 2, 1));
  return d.toISOString().slice(0, 7);
}

/** True once per IST hour inside the working hours. `slot` = "yyyy-MM-dd HH"; `lastSlot` = the last one that succeeded. */
function shouldTick_(slot, lastSlot) {
  var hour = Number(slot.slice(11));
  return hour >= TICK_FROM_HOUR && hour <= TICK_TO_HOUR && slot !== lastSlot;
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
// Clock: started every 5 minutes by the trigger that setup() creates
// ---------------------------------------------------------------------------------------------

function tick() {
  var props = PropertiesService.getScriptProperties();
  var slot = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd HH");
  if (!shouldTick_(slot, props.getProperty("lastTick"))) return;
  try {
    var res = UrlFetchApp.fetch(SITE_URL + "/api/cron/attendance-tick", { headers: { Authorization: "Bearer " + SECRET }, muteHttpExceptions: true });
    if (res.getResponseCode() === 200) props.setProperty("lastTick", slot);
    else console.error("tick: HTTP " + res.getResponseCode() + " " + res.getContentText().slice(0, 300));
  } catch (err) {
    console.error("tick: " + err); // not marked as done, so the next run (5 minutes later) tries again
  }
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
    var a = upsert_(archive, ARCHIVE_HEADERS.length, [0, 1, 2], cleanRows_(archiveIn, ARCHIVE_HEADERS.length, /^\d{4}-\d{2}-\d{2}$/, todayKey), function (r) { return r[0] >= windowStart; });
    var prevMonth = prevMonthKey_(todayKey);
    var m = upsert_(data, DATA_COLS, [0, 1], cleanRows_(body.months, DATA_COLS, /^\d{4}-\d{2}$/, todayKey.slice(0, 7)), function (r) { return r[0] >= prevMonth; });

    // Live view only (NOT a record): overwritten every push.
    today.getRange("B2").setNumberFormat("@").setValue(stamp);
    writeView_(today, TODAY_FIRST_ROW, TODAY_HEADERS.length, body.today);
    showNewMonth_(ss, todayKey.slice(0, 7));

    return json_({ ok: true, today: body.today.length, archive: a, months: m });
  } finally {
    lock.releaseLock();
  }
}

/** On the first push of a new month, moves the Month tab to that month. Otherwise the reader's own choice is left alone. */
function showNewMonth_(ss, month) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty("shownMonth") === month) return;
  try {
    SpreadsheetApp.flush(); // the dropdown list is a formula over the rows written above
    ss.getSheetByName(VIEW).getRange("B1").setValue(month);
    props.setProperty("shownMonth", month);
  } catch (err) {
    console.error("showNewMonth: " + err); // only a view; tried again on the next push
  }
}

/** Applies mergeKeyed_ to a sheet: updates single rows, appends new ones at the bottom. Never clears or deletes. */
function upsert_(sheet, cols, keyCols, incoming, canUpdate) {
  var n = Math.max(0, sheet.getLastRow() - 1);
  var existing = n ? sheet.getRange(2, 1, n, cols).getValues().map(function (r) { return normRow_(r, cols); }) : [];
  var plan = mergeKeyed_(existing, incoming, keyCols, canUpdate);

  plan.updates.forEach(function (u) {
    sheet.getRange(u.index + 2, 1, 1, cols).setNumberFormat("@").setValues([normRow_(u.row, cols)]);
  });
  if (plan.appends.length) {
    var firstRow = n + 2;
    var need = firstRow + plan.appends.length - 1;
    if (sheet.getMaxRows() < need) sheet.insertRowsAfter(sheet.getMaxRows(), need - sheet.getMaxRows());
    var range = sheet.getRange(firstRow, 1, plan.appends.length, cols);
    range.setNumberFormat("@");
    range.setValues(plan.appends.map(function (row) { return normRow_(row, cols); }));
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

function headerRow_(range, headers) {
  range.setNumberFormat("@").setValues([headers]).setFontWeight("bold").setBackground("#e8eaed");
}

function colourStatus_(sheet, a1) {
  var range = sheet.getRange(a1);
  sheet.setConditionalFormatRules([["Done", "#c8e6c9"], ["On site", "#bbdefb"], ["At work", "#bbdefb"], ["On leave", "#d1c4e9"], ["Not come", "#ef9a9a"], ["No check out", "#ffcc80"], ["Needs checking", "#ffe082"], ["Rejected", "#e57373"]].map(function (p) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(p[0]).setBackground(p[1]).setRanges([range]).build();
  }));
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  function tab(name) { return ss.getSheetByName(name) || ss.insertSheet(name); }

  // Names used by the older version of this script. Renamed, so nothing in them is lost.
  var oldView = ss.getSheetByName("Month View");
  if (oldView && !ss.getSheetByName(VIEW)) oldView.setName(VIEW);
  var oldArchive = ss.getSheetByName("Archive");
  if (oldArchive && !ss.getSheetByName(ARCHIVE)) {
    if (oldArchive.getLastRow() <= 1) {
      oldArchive.clear();
      oldArchive.setName(ARCHIVE);
    } else {
      oldArchive.setName("Archive (old)").hideSheet(); // has records in the old columns: kept exactly as they are
    }
  }

  // --- Today (live view, not a record, so it can be rebuilt from scratch)
  var today = tab(TODAY);
  today.clear();
  today.clearConditionalFormatRules();
  today.getRange("A1").setValue("Today").setFontWeight("bold").setFontSize(16);
  today.getRange("A2").setValue("Last updated:").setFontColor("#666666");
  today.getRange("B2").setFontColor("#666666");
  today.getRange("A3").setValue("Updates every hour, 8 AM to 10 PM. Please do not type here.").setFontColor("#999999").setFontSize(9);
  headerRow_(today.getRange(4, 1, 1, TODAY_HEADERS.length), TODAY_HEADERS);
  today.setFrozenRows(4);
  [160, 200, 90, 90, 110, 130, 360, 90, 100, 90, 90, 420].forEach(function (w, i) { today.setColumnWidth(i + 1, w); });
  colourStatus_(today, "F5:F");

  // --- All Records (permanent record, append-only)
  var archive = tab(ARCHIVE);
  archive.getRange(1, 1, archive.getMaxRows(), ARCHIVE_HEADERS.length).setNumberFormat("@");
  headerRow_(archive.getRange(1, 1, 1, ARCHIVE_HEADERS.length), ARCHIVE_HEADERS);
  archive.setFrozenRows(1);
  [100, 160, 200, 90, 90, 110, 130, 360, 90, 100, 90, 90, 420].forEach(function (w, i) { archive.setColumnWidth(i + 1, w); });
  archive.clearConditionalFormatRules();
  colourStatus_(archive, "G2:G");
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
  var head = ["Month", PERSON, PLACE + "s"];
  for (var d = 1; d <= 31; d++) head.push(String(d));
  head = head.concat(["Present days", "Late", "Absent", "Needs checking"]);
  data.getRange(1, 1, 1, DATA_COLS).setNumberFormat("@").setValues([head]).setFontWeight("bold").setBackground("#e8eaed");
  data.setFrozenRows(1);

  // --- Legend (hidden; also holds the month list that feeds the dropdown)
  var legend = tab(LEGEND);
  legend.clear();
  legend.getRange("A1:B1").setValues([["Code", "Meaning"]]).setFontWeight("bold");
  var codes = [
    ["P", "Present (full day)"],
    ["L", "Present, came late"],
    ["H", "Half day"],
    ["S", "Short (under half day)"],
    ["A", "Absent"],
    ["N", "No check out (needs checking)"],
    ["R", "Rejected by Admin"],
    ["…", "Day in progress"],
    ["–", "Sunday / holiday, no work"]
  ];
  if (COMPANY_SHEET) codes.push(["CL", "Casual leave"], ["SL", "Sick leave"], ["UL", "Unpaid leave"], ["WFH", "Work from home"], ["½…", "Half-day leave and no check in"]);
  legend.getRange(2, 1, codes.length, 2).setNumberFormat("@").setValues(codes);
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
  view.getRange("C1").setValue("<- pick a month").setFontColor("#666666");
  view.getRange("A2").setValue("Last updated:");
  view.getRange("B2").setFormula("=Today!B2");

  // Weekday row (row 3) and day-number row (row 4); weekday blank past month end.
  var dayHead = [PERSON, PLACE];
  for (var i = 1; i <= 31; i++) dayHead.push(i);
  dayHead = dayHead.concat(["Present days", "Late", "Absent", "Needs checking"]);
  view.getRange(4, 1, 1, dayHead.length).setValues([dayHead]).setFontWeight("bold").setBackground("#e8eaed").setHorizontalAlignment("center");
  for (var c = 1; c <= 31; c++) {
    view.getRange(3, 2 + c).setFormula(
      '=IFERROR(IF(' + c + '<=DAY(EOMONTH(DATEVALUE($B$1&"-01"),0)),TEXT(DATE(VALUE(LEFT($B$1,4)),VALUE(RIGHT($B$1,2)),' + c + '),"ddd"),""),"")'
    );
  }
  view.getRange(3, 3, 1, 31).setFontColor("#666666").setHorizontalAlignment("center").setFontSize(9);
  view.getRange("G1").setValue("P present, L late, H half day, S short day, A absent, N no check out, R rejected, – Sunday/holiday" + (COMPANY_SHEET ? ", CL/SL/UL casual/sick/unpaid leave, WFH work from home, ½ half day" : "")).setFontColor("#666666").setFontSize(9);
  // Only people with at least one marked day that month, so the calendar has no empty rows.
  view.getRange("A5").setFormula('=IFERROR(FILTER({Data_Months!B2:C, Data_Months!D2:AL}, Data_Months!A2:A=$B$1, BYROW(Data_Months!D2:AH, LAMBDA(r, COUNTIF(r, "?*")>0))), "No data for this month")');
  view.getRange("C5:AG").setHorizontalAlignment("center");
  view.setFrozenRows(4);
  view.setFrozenColumns(2);
  view.setColumnWidth(1, 160);
  view.setColumnWidth(2, 140);
  view.setColumnWidths(3, 31, 34);

  // Colour the codes.
  var grid = view.getRange("C5:AG200");
  var rules = [];
  [["P", "#c8e6c9"], ["L", "#ffe082"], ["H", "#fff59d"], ["S", "#ffcc80"], ["A", "#ef9a9a"], ["N", "#ce93d8"], ["R", "#e57373"], ["–", "#eeeeee"], ["CL", "#d1c4e9"], ["SL", "#d1c4e9"], ["UL", "#d1c4e9"], ["½CL", "#d1c4e9"], ["½SL", "#d1c4e9"], ["½UL", "#d1c4e9"], ["WFH", "#b2dfdb"], ["½WFH", "#b2dfdb"]].forEach(function (p) {
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(p[0]).setBackground(p[1]).setRanges([grid]).build());
  });
  view.setConditionalFormatRules(rules);

  // --- Triggers: weekly backup (Mondays ~03:00 IST) and the 5-minute clock. Replace ours, never someone else's.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "weeklyBackup" || t.getHandlerFunction() === "tick") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("weeklyBackup").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).inTimezone("Asia/Kolkata").create();
  if (!COMPANY_SHEET) ScriptApp.newTrigger("tick").timeBased().everyMinutes(5).create();

  // --- Order and visibility: the three tabs people read come first, helpers are hidden (not deleted).
  [today, view, archive].forEach(function (sheet, i) {
    sheet.showSheet();
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(i + 1);
  });
  data.hideSheet();
  legend.hideSheet();

  ss.setActiveSheet(today);
  ss.toast("Setup done (tabs, hourly update and weekly backup ready). Now: Deploy > Manage deployments > Edit > New version.", "Attendance", 10); // toast, not alert: an alert blocks the run until someone clicks OK
}
