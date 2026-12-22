# Attendance -> Google Sheet: setup

The sheet is the **permanent record**. The app only pushes into it; nothing the app sends can delete or shrink it.

| Tab | What it is |
|---|---|
| **Archive** | One row per supervisor per day. New rows are appended. A row can still be corrected for 2 days, then it is frozen for good. **This is the record.** Protected: only the script writes here. |
| **Data_Months** | One row per supervisor per month (P/L/A codes). Only the current and previous month can change; older months are frozen and stay forever. Feeds **Month View**. |
| **Today** | Live view only, overwritten every push. Not a record. |
| **Month View / Legend** | Month dropdown + colour calendar, built from Data_Months. |

If the app's database is ever lost, an empty push changes nothing in Archive or Data_Months.
A copy of the whole sheet is saved to Drive every Monday (~03:00 IST, files named `Attendance backup YYYY-MM-DD`, newest 8 kept).

Limits to know: a person who owns the sheet can still delete it or its tabs (the weekly backups and Google's version history are the safety net). The Archive key uses the supervisor's name, so renaming a supervisor starts a new row series (nothing is lost, it just splits).

## First-time setup (about 10 minutes)
1. Open the Google Sheet. **Extensions > Apps Script**.
2. Delete the sample code, paste all of [attendance-sheet-receiver.gs](attendance-sheet-receiver.gs).
3. Replace `PASTE-A-LONG-RANDOM-STRING-HERE` with a long random string (32+ characters). Keep a copy: it is your `SHEET_WEBHOOK_SECRET`.
4. Pick `setup` in the function dropdown, click **Run**, allow the permissions (it may say "unverified app": Advanced > Go to project). This builds the tabs, protects Archive and sets the weekly backup.
5. **Deploy > New deployment > type: Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, copy the **Web app URL** (this is your `SHEET_WEBHOOK_URL`).
   - "Anyone" only means the URL can be reached; without the secret the script refuses the request.
6. Put both values in `.env` (local test) and in Vercel env: `SHEET_WEBHOOK_URL`, `SHEET_WEBHOOK_SECRET`.

## Updating the script later (same URL, same secret)
1. Apps Script editor: replace the code with the new file, set `SECRET` to **the same value as before**, Save.
2. Run `setup` again (safe: it rebuilds layout only, never touches records; it also re-arms the weekly backup).
3. **Deploy > Manage deployments > pencil (Edit) > Version: New version > Deploy.** The URL stays the same.
4. First time only: run `weeklyBackup` once from the function dropdown and allow the Drive permission. Check a copy named `Attendance backup ...` appeared in Drive.

## Go-live / switch
- GitHub: repository secret `CRON_SECRET` and repository **variable** `SHEET_SYNC_ENABLED` = `true` (Settings > Secrets and variables > Actions).
- Run the workflow "Attendance sheet sync" once by hand (Actions tab > Run workflow) and check the sheet.
- Switch off any time: set `SHEET_SYNC_ENABLED` to anything but `true`. The sheet keeps everything it has.
