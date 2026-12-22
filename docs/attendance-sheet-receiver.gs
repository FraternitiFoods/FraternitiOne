/**
 * Fraterniti One -> attendance copy in this Google Sheet (one-way, read-only copy).
 * Receives the JSON that /api/cron/attendance-sheet POSTs every ~10 minutes and overwrites two tabs:
 *   "Today"        every supervisor for today (checked in + NOT CHECKED IN)
 *   "Data_Months"  current month + the 3 before it, one row per supervisor per month
 * "Month View" (dropdown + calendar grid) and "Legend" are built by setup() and only read Data_Months.
 * Do not type in Today / Data_Months: the next push overwrites them. Do your own work in other tabs.
 *
 * Setup: see docs/attendance-sheet-setup.md.
 */

// Any long random string (32+ chars). The SAME value goes in the app's SHEET_WEBHOOK_SECRET.
var SECRET = "PASTE-A-LONG-RANDOM-STRING-HERE";

var TODAY = "Today";
var DATA = "Data_Months";
var VIEW = "Month View";
var LEGEND = "Legend";

var TODAY_HEADERS = ["Supervisor", "Site", "Status", "Check-in", "Check-out", "Hours", "Late", "Flags", "Review"];
var TODAY_FIRST_ROW = 5;
var DATA_COLS = 38; // Month, Supervisor, Sites, days 1-31, Present, Late, Absent, To review

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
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

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: "busy" });
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var today = ss.getSheetByName(TODAY);
    var data = ss.getSheetByName(DATA);
    if (!today || !data) return json_({ ok: false, error: "run setup() first" });

    today.getRange("B2").setNumberFormat("@").setValue(String(body.asOf || ""));
    writeBlock_(today, TODAY_FIRST_ROW, TODAY_HEADERS.length, body.today);
    writeBlock_(data, 2, DATA_COLS, body.months);
    return json_({ ok: true, today: body.today.length, months: body.months.length });
  } finally {
    lock.releaseLock();
  }
}

/** Clears everything from firstRow down, then writes rows as plain text (so nothing is ever read as a formula). */
function writeBlock_(sheet, firstRow, cols, rows) {
  var needed = firstRow + rows.length;
  if (sheet.getMaxRows() < needed) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
  sheet.getRange(firstRow, 1, sheet.getMaxRows() - firstRow + 1, cols).clearContent();
  if (rows.length === 0) return;
  var range = sheet.getRange(firstRow, 1, rows.length, cols);
  range.setNumberFormat("@");
  range.setValues(rows.map(function (r) {
    var out = [];
    for (var i = 0; i < cols; i++) out.push(r[i] === undefined || r[i] === null ? "" : String(r[i]));
    return out;
  }));
}

/** Run this ONCE from the editor (Run > setup). Safe to run again: it only rebuilds the layout, never touches data. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  function tab(name) { return ss.getSheetByName(name) || ss.insertSheet(name); }

  // --- Today
  var today = tab(TODAY);
  today.getRange("A1").setValue("Attendance - Today (live copy from Fraterniti One, read-only)").setFontWeight("bold").setFontSize(14);
  today.getRange("A2").setValue("Last updated (IST):");
  today.getRange("A3").setValue("Refreshes about every 10 minutes between 08:30 and 20:30 IST. Do not type here; it gets overwritten.").setFontColor("#666666");
  today.getRange(4, 1, 1, TODAY_HEADERS.length).setValues([TODAY_HEADERS]).setFontWeight("bold").setBackground("#e8eaed");
  today.setFrozenRows(4);

  // --- Data_Months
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
  // Default to the current month first (the month list is empty until the first push, so the rule below would reject it).
  picker.clearDataValidations(); // clear() does not remove an old dropdown rule, which would reject the value below
  picker.setNumberFormat("@").setBackground("#fff8e1").setFontWeight("bold");
  picker.setValue(Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM"));
  picker.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(legend.getRange("D2:D"), true).setAllowInvalid(false).build());
  view.getRange("C1").setValue("<- pick a month (current month + 3 before). Read-only copy of Fraterniti One.").setFontColor("#666666");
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

  ss.setActiveSheet(view);
  ss.toast("Setup done. Now: Deploy > New deployment > Web app.", "Attendance", 10); // toast, not alert: an alert blocks the run until someone clicks OK
}
