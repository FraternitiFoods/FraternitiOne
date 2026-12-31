# Attendance -> Google Sheet: setup

The sheet is the **permanent record** and also the **clock** for the attendance emails. The app only pushes into it; nothing the app sends can delete or shrink it.

| Tab | What it is |
|---|---|
| **Today** | Who came today, in / out times, hours, status. Overwritten every hour. Not a record. |
| **Month** | Pick a month: colour calendar per supervisor. Moves to the new month by itself. |
| **All Records** | One row per supervisor per day. A row can still be corrected for 2 days, then it is frozen for good. **This is the record.** Protected: only the script writes here. |
| (both) At site .. Where | Last 5 columns: hours:minutes at the check-in site, at other saved places, away, without signal, and the full list. Empty for rows frozen before the script was updated. |
| Data_Months, Legend (hidden) | Helpers that feed Month. Only the current and previous month can change; older months stay forever. |

If the app's database is ever lost, an empty push changes nothing in All Records or Data_Months.
A copy of the whole sheet is saved to Drive every Monday (~03:00 IST, files named `Attendance backup YYYY-MM-DD`, newest 8 kept).

**The clock:** the script's `tick()` runs every 5 minutes, but calls the site only once per hour (06:00-23:00 IST), so the database can sleep in between. The site (`/api/cron/attendance-tick`) then sends the emails that are due (Attendance > Settings > Emails) and refreshes the sheet (8 AM-10 PM). If a call fails, it is tried again 5 minutes later. **No script trigger = no emails on time.**

Limits to know: a person who owns the sheet can still delete it or its tabs (the weekly backups and Google's version history are the safety net). The All Records key uses the supervisor's name, so renaming a supervisor starts a new row series (nothing is lost, it just splits). Marking a supervisor as test stops new rows, but rows already in the sheet stay until someone deletes them by hand.

## First-time setup (about 10 minutes)
1. Open the Google Sheet. **Extensions > Apps Script**.
2. Delete the sample code, paste all of [attendance-sheet-receiver.gs](attendance-sheet-receiver.gs).
3. Replace `PASTE-A-LONG-RANDOM-STRING-HERE` with a long random string (32+ characters). Keep a copy: it is your `SHEET_WEBHOOK_SECRET`.
4. Pick `setup` in the function dropdown, click **Run**, allow the permissions (it may say "unverified app": Advanced > Go to project). This builds the tabs, protects All Records, starts the clock and sets the weekly backup.
5. **Deploy > New deployment > type: Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, copy the **Web app URL** (this is your `SHEET_WEBHOOK_URL`).
   - "Anyone" only means the URL can be reached; without the secret the script refuses the request.
6. Put both values in Vercel env: `SHEET_WEBHOOK_URL`, `SHEET_WEBHOOK_SECRET`.

## Second sheet: company (office) employees
Use a **new, separate** Google Sheet. Same steps as above, with three differences:
1. In the pasted script change `var COMPANY_SHEET = false;` to `true` **before** running `setup`.
2. Use a **different** secret from the supervisors' sheet.
3. In Vercel env put the values in `COMPANY_SHEET_WEBHOOK_URL` and `COMPANY_SHEET_WEBHOOK_SECRET`, then redeploy.

It has no clock of its own: the supervisors' sheet calls the site every hour, and that call also sends the company emails and refreshes this sheet. Until the two values are set, the company sheet is simply skipped.

## Updating the script later (same URL, same secret)
1. Apps Script editor: copy your current `SECRET` value first. Replace the code with the new file, set `SECRET` to **the same value as before**, Save.
2. Run `setup` again and allow any new permission (safe: it rebuilds layout only, never touches records; it also re-arms the clock and the weekly backup).
3. **Deploy > Manage deployments > pencil (Edit) > Version: New version > Deploy.** The URL stays the same. **Without this step Google keeps running the old code.**

## Check / switch off
- Working: "Last updated" in the Today tab changes every hour. Apps Script > **Executions** shows every `tick` and any error.
- Push right now: GitHub > Actions > "Attendance sheet sync" > Run workflow.
- Stop everything: Apps Script > **Triggers** > delete `tick`. The sheet keeps everything it has.
