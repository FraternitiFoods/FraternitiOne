/**
 * Fraterniti One -> offer letters in this Google Sheet. One row per letter; a later save updates that row.
 * One-way: typing in the "Letters" tab is overwritten on the next update. Do your own work in another tab.
 * Columns must match offerSheetRow() in src/lib/offer-letter/sheet-sync.ts.
 */

// Any long random string. The SAME value goes in the app's OFFER_SHEET_WEBHOOK_SECRET.
var SECRET = "PASTE-A-LONG-RANDOM-STRING-HERE";

var TAB = "Letters";
var HEADERS = ["Letter date", "Name", "Position", "City", "Reporting date", "Accept by", "Salary (per month)", "Company", "Reporting to", "Address", "Created by", "Sent to", "Sent at", "Sent by", "Letter ID"];
var SALARY_COL = 7;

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
  if (!Array.isArray(body.rows)) return json_({ ok: false, error: "bad payload" });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: "busy" });
  try {
    var sheet = tab_();
    var idCol = HEADERS.length;
    var last = sheet.getLastRow();
    var ids = last > 1 ? sheet.getRange(2, idCol, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];

    body.rows.forEach(function (row) {
      if (!Array.isArray(row) || row.length !== HEADERS.length) return;
      var id = String(row[idCol - 1]);
      if (!id) return;
      var i = ids.indexOf(id);
      if (i === -1) {
        ids.push(id);
        i = ids.length - 1;
      }
      var range = sheet.getRange(i + 2, 1, 1, HEADERS.length);
      // Plain text, so nothing typed in the app is ever read as a formula. Salary stays a number.
      range.setNumberFormat("@");
      sheet.getRange(i + 2, SALARY_COL).setNumberFormat("#,##,##0");
      range.setValues([row.map(function (v, c) { return c === SALARY_COL - 1 ? Number(v) : String(v); })]);
    });
    return json_({ ok: true, rows: body.rows.length });
  } finally {
    lock.releaseLock();
  }
}

/** The "Letters" tab, created with its header row the first time. */
function tab_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(TAB);
  if (sheet) return sheet;
  var first = ss.getSheets()[0];
  sheet = first.getLastRow() === 0 ? first.setName(TAB) : ss.insertSheet(TAB);
  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold").setBackground("#e8eaed");
  sheet.setFrozenRows(1);
  return sheet;
}

/** Run once from the editor: asks Google for permission and builds the header row. */
function setup() {
  tab_();
}
