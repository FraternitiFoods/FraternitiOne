# Attendance -> Google Sheet: setup

One-way copy. The website is the source of truth; the sheet is read-only (anything typed in `Today` / `Data_Months` is overwritten on the next push).

## One-time setup (about 10 minutes)
1. Open the Google Sheet. **Extensions > Apps Script**.
2. Delete the sample code, paste all of [attendance-sheet-receiver.gs](attendance-sheet-receiver.gs).
3. Replace `PASTE-A-LONG-RANDOM-STRING-HERE` with a long random string (32+ characters). Keep a copy: it is your `SHEET_WEBHOOK_SECRET`.
4. Pick `setup` in the function dropdown, click **Run**, allow the permissions (it may say "unverified app": Advanced > Go to project). This builds the tabs.
5. **Deploy > New deployment > type: Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, copy the **Web app URL** (this is your `SHEET_WEBHOOK_URL`).
   - "Anyone" only means the URL can be reached; without the secret the script refuses the request.
6. Put both values in `.env` (local test) and, at go-live, in Vercel env:
   `SHEET_WEBHOOK_URL="<web app url>"`, `SHEET_WEBHOOK_SECRET="<the secret>"`.
7. If you later change the script, use **Deploy > Manage deployments > Edit > New version** (the URL stays the same).

## Go-live (only when the owner says so)
- Vercel env vars set, code deployed.
- GitHub: repository secret `CRON_SECRET` (already used by the gap check) and repository **variable** `SHEET_SYNC_ENABLED` = `true`.
- Run the workflow "Attendance sheet sync" once by hand (Actions tab > Run workflow) and check the sheet.
- Switch off any time: set `SHEET_SYNC_ENABLED` to anything but `true`.
