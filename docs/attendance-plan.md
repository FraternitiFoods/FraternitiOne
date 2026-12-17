# Attendance module for Fraterniti One: plan

Branch: `new-main` only. No branch switching. Add this file as `docs/attendance-plan.md` and link it from `plan.md` as the next section number.
Owner: Abhishek (tech). Ask for a human only where section 14 says so.

## 0. Mental model (read this first)

Think of it as four small things connected to the site master that already exists:

```
 Site (has GPS point + radius)  <---- set once by Admin, standing on the site
        |
 Supervisor (Fraterniti One user, role "Site Supervisor", assigned to 1+ sites)
        |  opens /attendance on phone
        v
 Check In  ->  2 Presence Checks  ->  Check Out        (each = selfie + GPS + server time)
        |
        v
 AttendanceDay (one row per supervisor per day)  +  AttendanceEvent (every tap, with flags)
        |
 Workers (roster per site, supervisor ticks Present/Half/Absent daily)
        |
 Admin dashboard: today, flags, month table, export, phone reset
```

Cause and effect in one line each:
- Supervisor taps a button -> browser sends selfie + GPS -> server stamps its own time, compares GPS with the site, compares the device with the registered one -> saves the event with flags.
- A flag never blocks the supervisor. It only marks the row for Admin to look at. (Exception: a phone that is not registered blocks, see 6.)
- Photos live in image storage. Database stores only the URL.

## 1. Users and screens

Roles (use the existing module-level RBAC, add a module "attendance"):
- **Admin**: everything. For now only Admin views reports (confirmed by user).
- **Site Supervisor** (new role): own attendance, presence checks, own sites' workers. Cannot see anyone else's attendance. Cannot see other sites.

Login: **mobile number + password**, as a normal Fraterniti One user. Admin creates the supervisor (admin-only registration already exists). Allow the login form to accept mobile number in place of email for this role (store a unique normalized 10-digit mobile on the user). Keep existing session auth, hashing and rate limiting. Add a login lockout if none exists (30 failed tries / 15 min globally is too loose; use per-account + per-IP).

Sidebar: new item **Attendance**. Admin sees the admin area, supervisor lands straight on the one-screen supervisor page.

## 2. UI/UX rules (users are not tech people)

Mobile first. Design for a cheap Android phone, bright sunlight, one thumb.
- Bilingual labels, Hindi first with English small underneath ("चेक इन / Check In"). Language toggle not needed.
- Supervisor home is ONE screen: name + site, today's status line, one huge primary button for the next action, nothing else.
  - State machine of the button: `Check In` -> (when a presence window is open) `Presence Check` -> `Check Out` -> "Aaj ki attendance ho gayi".
  - Then below, a plain card "Workers aaj" (see 8).
- Tap button -> camera opens by itself -> big round capture button -> "Location le rahe hain..." -> green tick screen with time. Max 3 taps.
- Errors in plain Hindi/English with the fix: "Location band hai. Phone settings mein Location ON karo." Never show codes or stack traces.
- Large touch targets (min 56px), high contrast, no tables on the supervisor side, no horizontal scroll.
- Works on slow 3G: compress photo on the phone before upload (section 7), show a progress state, retry button, never lose a capture (keep it in memory until upload succeeds; if network fails offer "Retry").
- Admin side can be richer (tables, filters) but keep it clean and consistent with the existing look (cream / deep green style used on franchisee pages or the dark premium style used internally, follow whatever the internal pages use).

## 3. Data model (new tables, same Postgres as Fraterniti One unless there is a concrete reason not to; decide and write the reason in the plan)

Use the existing `Site`/project and `User` tables. Do not duplicate them. Names are suggestions; follow repo conventions.

- `User` additions: `mobile` (unique, nullable for non-supervisors), `deviceId` (nullable), `deviceBoundAt`.
- `SiteGeo` (or columns on Site): `lat`, `lng`, `radiusM` (default 200), `geoSetBy`, `geoSetAt`.
- `SupervisorSite`: userId, siteId (many to many).
- `AttendanceDay`: id, userId, siteId, date (Asia/Kolkata local date), checkInAt, checkOutAt, status (`OPEN`, `COMPLETE`, `NO_CHECKOUT`, `MANUAL`), hoursWorked, late (bool), dayType (`FULL`/`HALF`/`SHORT`/`ABSENT`), reviewStatus (`PENDING`/`OK`/`REJECTED`), reviewedBy, reviewReason. Unique (userId, date).
- `AttendanceEvent`: id, dayId, type (`CHECK_IN`/`PRESENCE`/`CHECK_OUT`), serverTime, lat, lng, accuracyM, distanceFromSiteM, photoUrl, deviceId, userAgent, ip, flags (text[]), windowIndex (for presence).
- `PresenceWindow` setting (see 9).
- `Worker`: id, siteId, name, trade (mistri, painter, electrician, helper, other), contractor (text, optional), active.
- `WorkerAttendance`: workerId, date, status (`PRESENT`/`HALF`/`ABSENT`), markedBy, markedAt. Unique (workerId, date).
- `AttendanceSetting` (single row or key/value): shiftStart (09:30), lateAfterMinutes (0), halfDayMinHours (4), fullDayMinHours (7), radiusDefault (200), weakGpsAccuracyM (100), selfieRequired (true), presenceWindows (json), photoRetentionDays (90), deviceLock (true).
- `AuditLog`: reuse the existing audit table for every admin change (geo set, phone reset, manual entry, review, setting change).

Indexes: (userId,date), (siteId,date), events by dayId.

## 4. Check In / Check Out rules (server enforced, never trust the client)

- **Time = server time**, Asia/Kolkata. Ignore client clock.
- One `AttendanceDay` per supervisor per local date. Second Check In same day -> refused with a friendly message.
- Check Out needs an open day. Check Out after midnight for a day still open -> allowed against that open day but flagged `Late checkout`; otherwise the end-of-day job closes it (see 12).
- Supervisor must be assigned to the chosen site. If assigned to several sites, show a dropdown preselected with last used. Check Out at a different site than Check In -> flag `Checkout at other site`.
- Distance = haversine(site point, event point). Flag `Outside site` if distance > radius. Do not block.
- Flag `Weak GPS` if accuracy > weakGpsAccuracyM. Flag `Site location not set` if site has no geo (and show admin a warning list).
- Flag `Teleport` if the speed implied between two consecutive events of the same day is above ~150 km/h (cheap spoof check).
- Hours = checkOut - checkIn. Day type by AttendanceSetting. `late` = checkIn after shiftStart + lateAfterMinutes.
- Hours only count as clean when: Check Out is inside the site, and no presence check was missed. Otherwise `dayType` is still computed but the row gets `reviewStatus = PENDING` with the reason flags so Admin decides.

## 5. Selfie and camera

- Selfie required by default (setting). Capture on all three event types.
- Use **live camera via `getUserMedia`** on the website (front camera, `facingMode: "user"`). This works on fraterniti.one over HTTPS (it failed earlier only because the old Google Apps Script page ran in a sandboxed iframe). Fall back to `<input type="file" accept="image/*" capture="user">` if camera permission is denied or unsupported. Fallback photos get flag `Photo not live` if `lastModified` is older than 5 minutes.
- Do not allow picking from gallery in the main path.
- Ask permission with a plain explanation first ("Camera aur Location sirf attendance ke liye").

## 6. Anti proxy: device lock

Facts from the pilot: shared password lets someone mark another person's attendance. So:
- Each supervisor is bound to one phone/browser. On first successful login generate a random `deviceId` (UUID, stored in `localStorage` and a cookie), send with every event, store on the User at first attendance action (`deviceBoundAt`).
- Another device for the same user -> **block** with: "Ye aapka registered phone nahi hai. Admin se baat karo." and notify Admin list (log event with flag `Different phone`).
- One phone one person: the same deviceId used by two users -> flag `Phone of another user` on both.
- Admin has a **Reset phone** button per user (audit logged).
- Known weakness, accept and document: clearing browser data or incognito looks like a new phone, then Admin resets. Tell supervisors not to use incognito or clear data.
- Honest limit: this stops casual proxying, not a determined person with a spoofing app. That is why selfie, presence checks and review exist.

## 7. Storage

Decisions already made by the user: free, as much storage as possible, fast.

- **Database**: same Postgres as the new-main app, new tables only. A separate Neon DB is not needed: attendance rows are tiny (~1 KB per event; 50 supervisors x ~4 events/day is ~6 MB/month), and sharing the DB keeps Site/User joins and one backup. Only create a separate DB if you find a concrete blocker, and write it down.
- **Images**: never in Postgres, only URLs.
  - Default: **Cloudinary**, already used for BOQ photos. Folder `attendance/YYYY-MM`. Signed uploads from the server (no secret in the browser), or an upload route that receives the already compressed file.
  - Compress on the phone before upload: resize to max ~800 px on the long side, JPEG quality ~0.6, target 60-100 KB. This is the main lever for both speed and free storage.
  - Rough size: 50 supervisors x 4 selfies/day x ~80 KB = ~16 MB/day, ~0.5 GB/month, ~1.5 GB for the default 90 day retention. Verify the CURRENT free limits of Cloudinary (credits are shared between storage, bandwidth and transformations), Cloudflare R2 (generous free storage, no egress fees, S3 API) and Vercel Blob. Pick the option that fits ~1.5 GB with headroom and is fastest. Write the comparison and your choice into the plan. If Cloudinary's free credits will be squeezed by BOQ photos too, prefer R2 for attendance.
  - Opening a photo: the thumbnail/link opens the full image in a **new tab** (the behaviour the user likes in the Site Exp sheet). Admin tables show a small thumbnail (use a ~100 px transformed URL or a tiny client-made thumbnail).
  - Retention: setting `photoRetentionDays` (default 90). A scheduled cleanup deletes old image files and nulls `photoUrl`, keeping the event row. Admin can change the number.
- Use a CDN URL, lazy loading, no full-size images in lists.

## 8. Workers (contractors, labour)

They have no phone login. The supervisor does it for them.
- Supervisor maintains a roster per site: name, trade, optional contractor name. Add / edit / deactivate on the supervisor page ("Workers").
- Daily card: list of active workers, each with three tap buttons Present / Half / Absent (default unmarked), a **Mark all present** button, and a summary "12 present, 2 half, 1 absent".
- Can edit today and yesterday only. Older edits need Admin.
- No selfie or GPS for workers. Record who marked and when. Optional later: trade-wise headcount report.
- A worker can exist at one site at a time. Moving sites = deactivate and add.

## 9. Presence checks (replace "tracking after check in")

A web page cannot track a phone in the background, so we verify at fixed points instead.
- Admin-editable windows, default two: 12:00-13:30 and 15:30-17:00 IST.
- When a window is open and the supervisor is checked in, the home button becomes **Presence Check** (selfie + GPS, same flow and same flags).
- Missed window = no PRESENCE event for that window. Compute "missed" lazily when reading (do not depend on a cron), because Vercel Hobby cron runs only once a day.
- Show the supervisor a gentle banner while a window is open. No notification (web only). Optional later: WhatsApp reminder, not now.
- The Admin view shows per day: `CI 09:41 ✓  PC1 ✓  PC2 ✗  CO 18:05 outside`.
- Supervisors are told in writing that location is taken ONLY at these taps, never in the background.

## 10. Admin area

Pages under Attendance (admin only for now):
1. **Today**: cards (checked in, not yet, late, flagged, missed presence), table with name, site, times, flags, selfie thumbnails. Filters: site, flag, date.
2. **Review**: queue of `PENDING` rows with flags. Actions: Approve, Reject with reason, Manual entry (set times with mandatory reason). All audit logged.
3. **Month table**: supervisor x day grid with P / H / A / L marks and totals, per site filter. Export CSV and XLSX.
4. **Workers**: per site daily count and monthly totals by trade/contractor. Export.
5. **Supervisors**: list, assigned sites, registered phone, **Reset phone**, activate/deactivate.
6. **Sites**: list with geo status. Edit page has **Use current location** (Admin or the supervisor standing on site presses it; it captures GPS and shows accuracy; only save if accuracy <= 50 m, else ask to retry) plus radius field (100-500, default 200). Sites without geo shown as a red warning.
7. **Settings**: all `AttendanceSetting` values.

## 11. Privacy and safety

- Location and photo only at explicit taps (check in, presence, check out, site geo set). No background tracking.
- Show a short consent text on first use, store acceptance time.
- Mobile numbers and photos visible to Admin only. Photos are not publicly listed (unguessable URLs at minimum; signed URLs if the chosen store supports it cheaply).
- No secrets in code or git. Cloudinary/R2 keys in env vars. Rate limit login and upload routes. Validate file type and size server side (max ~500 KB after compression).

## 12. Background jobs (Vercel cron, Hobby = once per day)

- Once a day (e.g. 23:50 IST): close open days -> status `NO_CHECKOUT`, `reviewStatus=PENDING`, flag `No checkout`.
- Once a day: photo retention cleanup.
- Anything finer than daily must be computed on read.

## 13. Edge cases to handle explicitly

- GPS permission denied or location off: do not let the event save with fake coordinates. Show how to fix. Offer one retry. If still impossible, allow save with flag `No location` only if Admin enabled "allow without location" (default off).
- Phone clock wrong: ignored, server time used.
- Double tap / retry: idempotency key per capture so a flaky network cannot create two events.
- Upload fails after GPS captured: keep both in memory, retry upload, never ask the supervisor to start again.
- Supervisor assigned to two sites, forgot to switch: Check Out at other site flag.
- Check In on a Sunday or holiday: allow, mark `Holiday work`. (Holiday calendar is optional, add a simple admin list.)
- Supervisor removed/deactivated: login blocked, history kept.
- Site geo changed later: old events keep their stored distance; do not recompute silently.
- Timezone: store UTC, compute date and shifts in Asia/Kolkata everywhere.
- Same mobile number entered twice: reject.
- Admin tests with their own number: allow Admin to also mark attendance for testing only if a setting `adminCanMark` is on.
- Slow phones: no heavy libraries on the supervisor pages; keep the bundle small.

## 14. Things that need a human (flag them, keep building everything else)

1. Image storage credentials (Cloudinary reuse is already there, or a new R2 bucket and keys).
2. The first real GPS point for each site (someone must stand on site and press the button). Seed sample coordinates for local testing and clearly mark them fake.
3. Supervisor list: names, mobile numbers, sites. (Admin creates them in the app. A CSV import page is a nice to have.)
4. Written consent wording from the company (placeholder text is fine to start).
5. Real phone testing with one supervisor on a cheap Android and one iPhone before roll out.

## 15. Build phases (finish and show each before the next)

- P0. Read the repo (auth, RBAC, site model, image upload code, Cloudinary usage, cron, i18n if any). Write a short findings note and the storage decision into this file. Ask nothing unless blocked.
- P1. Schema + migrations, role + module permission, mobile login, supervisor-site assignment, site geo + "Use current location", settings page with defaults.
- P2. Supervisor page: Check In / Check Out with live camera, GPS, compression, upload, device lock, flags, friendly errors.
- P3. Presence checks and lazy missed-window logic, end-of-day close job.
- P4. Workers roster and daily ticking.
- P5. Admin: Today, Review, Month table, Workers report, Supervisors (reset phone), exports.
- P6. Retention cleanup, audit log coverage, rate limits, hardening.
- P7. Tests and UAT checklist.

## 16. Tests (write them, run them)

Unit: haversine and radius flag, day type and late rules, server date rollover at midnight IST, teleport flag, one-per-day constraint, device lock cases, presence window logic.
Integration: login by mobile, supervisor cannot read others, Admin-only routes, idempotent event post, upload size/type rejection.
Manual UAT on a real phone: permission flows (allow/deny), airplane mode during upload, wrong phone, outside site, weak GPS, camera fallback, Hindi text rendering.

## 17. Replaces the pilot

A pilot already exists (Google Apps Script + Netlify page) with test data only. Nothing to migrate. Keep it until this module is live, then retire it. Lessons from it that are already built into this plan: Apps Script iframes block the camera; multiple Google accounts break the Google-hosted page; shared passwords allow proxy attendance; date cells need explicit time format; the default "site location not set" made GPS checks silently useless, so the Sites page here warns loudly.

## 18. Definition of done

A real supervisor on a phone: logs in with mobile + password, checks in with a selfie in 3 taps, does two presence checks, checks out. Admin sees it with correct flags within seconds, can approve, can reset the phone, can export the month. Workers roster works. No secrets in git. Tests pass. Plan file updated with decisions and any deviations.

---

## 19. P0 Findings and Decisions (2026-12-16)

### Findings (confirmed from the repo)
- **Auth**: own session layer (`src/lib/session.ts`, `auth.ts`), bcrypt. `User` already has a unique optional `username`, and login (`src/app/(auth)/login/actions.ts`) already accepts email OR username. Per-account lockout already exists (5 wrong tries -> 15 min). Not per-IP.
- **RBAC**: `src/lib/role-access.ts` (`AppModule`, `canSeeModule`, `landingPathForRole`) drives sidebar + server checks. `Role` enum has no supervisor role. Adding a module = new `AppModule` + role list + sidebar entry (`src/components/app-sidebar.tsx`).
- **Sites**: `Site` (Site BOQ/Tracker master, has `isActive`) and `DashboardSite` (dashboard). Attendance should use `Site`. Neither has GPS columns.
- **Images**: Cloudinary (`src/lib/cloudinary.ts`) is used only for BOQ item photos. **Backblaze B2 (S3 API, `src/lib/storage.ts`) is already live** for Site Tracker evidence, with presigned URLs and a dev-disk fallback. Code comment: R2 was rejected earlier because it needs a credit card even for free use.
- **Cron**: Vercel cron, one job (`/api/cron/po-tracking`, 03:30 UTC), guarded by `CRON_SECRET`. Hobby = daily only.
- **Rate limit**: only `chat-rate-limit.ts` (onboarding chat). No general limiter. **i18n**: none; Hindi/English labels are plain strings.
- Next.js here is 16.x with breaking changes: read `node_modules/next/dist/docs/` before writing Next code.

### Decisions
1. **Database**: same Postgres, new tables only. No concrete blocker for a separate DB. Confirmed.
2. **Images: Backblaze B2, not Cloudinary (deviation from the plan default).** Reasons: (a) already integrated and working in this repo, no new account or card; (b) B2 free tier is 10 GB storage plus free daily egress, our estimate is ~1.5 GB at 90 days, so ~6x headroom; (c) Cloudinary free credits are shared with BOQ photos and are the tighter budget; (d) selfies are private, B2 bucket is private and we hand out short-lived presigned URLs, which fits "photos visible to Admin only" better than Cloudinary's public URLs. Tapping a photo opens the presigned URL in a new tab. Admin thumbnails: the same compressed image (60-100 KB) at small CSS size, lazy-loaded. R2 stays rejected (card needed). Vercel Blob Hobby is ~1 GB, too small. Cloudflare R2 limits (10 GB free, free egress) confirmed by search; Cloudinary and exact B2 numbers NOT re-verified online this session (search returned nothing for them), re-check before launch.
3. **Mobile login: reuse `User.username` = the 10-digit mobile number.** No new login column, no login-form change beyond a hint. A separate unique `mobile` column is only added for display/validation if you want it; default: skip it.
4. **New role `SITE_SUPERVISOR`** (additive enum migration), module `attendance`. Supervisor sees ONLY Attendance in the sidebar and lands on `/attendance`. Admin sees the admin area.
5. **Lockout**: keep the existing per-account lockout; adding per-IP limiting is P6.
6. **Cron**: add one daily job `/api/cron/attendance` (close open days + photo cleanup), same `CRON_SECRET` pattern.
7. Prod migration order (per CLAUDE.md): additive migration on prod before pushing code. Needs owner yes in that chat.

### Needs human (running list)
- [ ] B2 credentials: already in use for tracker? Confirm the same bucket may hold `attendance/` photos (prod env vars).
- [ ] Real GPS point per site (someone stands on site and taps the button).
- [ ] Real supervisor names, mobiles, sites.
- [ ] Consent wording (placeholder used).
- [ ] Real phone test: one cheap Android, one iPhone.

---

## 20. Build status

### P1 done (2026-12-16, preview DB only, uncommitted)
Built: schema + migration, role `SITE_SUPERVISOR`, `attendance` module + sidebar, mobile login (normalised to 10 digits, stored as `username`), Admin pages Overview / Sites (GPS) / Supervisors / Settings, audit logging. Supervisor home is a placeholder.

Deviations: Site GPS is its own table `AttSiteGeo` (Site table untouched). Supervisors have no real email: placeholder `<mobile>@supervisor.invalid` (never receives mail; forgot-password does not work for them, Admin sets a new password instead). No separate `mobile` column (username is the mobile). Admin hands the password over (no invite email).

Manual check (P1), as Admin:
1. Sidebar shows **Attendance**; Overview shows "0 / N sites with GPS" in red.
2. Sites: on a phone, tap **Use current location**, then **Save**. Try with Location blocked (plain message) and in a closed room (should refuse if accuracy > 50 m).
3. Supervisors: add one with a test mobile (e.g. 98765 43210) + password + a site.
4. Sign out, log in with `+91 98765 43210` (any format) + that password: you land on **Attendance** with only that item in the menu; typing /site-boq or /users in the URL does not show them.
5. Back as Admin: deactivate that supervisor, they can no longer log in. Delete the test supervisor from the DB afterwards (no delete button yet).

### P2 done (2026-12-16, preview DB only, uncommitted)
Built: supervisor one-screen home, capture flow (camera, GPS, compress, upload, retry), event API, record rules, Admin photo link. Deviations: consent acceptance is kept in the audit log, and the consent screen shows once per phone (localStorage). The rules tests live in `rules.test.ts`, the DB checks in `scripts/tmp-e2e-attendance-p2.ts` (preview DB, cleans up after itself). Supervisor does not see flags, only the green tick and the time.

Manual check (P2), on a real phone, as the test supervisor from P1 (site must have its GPS saved first):
1. Open fraterniti.one, log in with mobile + password: you see your site and one big green **चेक इन** button.
2. Tap it: consent screen once (OK), then the front camera opens. Tap the round button. Wait: green tick with the time.
3. Home now shows "चेक इन: HH:MM" and an orange **चेक आउट** button. Do Check Out the same way.
4. Try: Location OFF (plain message + Retry), camera permission denied (falls back to "कैमरा खोलो"), airplane mode just after the photo (Retry works, photo is not asked again), a second phone with the same login (blocked: "Ye aapka registered phone nahi hai").
5. Clean up afterwards: the day rows and photos of the test supervisor (no admin review page yet, P5).

### P3 done (2026-12-16, preview DB only, uncommitted)
Built: Presence Check (button, banner, API type), lazy window states, `Missed presence check` on Check Out, forgotten-day closing job + cron route. Deviation: the cron runs at 02:00 IST and closes days open for more than 14 hours (the plan said 23:50, which would close a night shift before it can check out). Retention cleanup joins this cron in P6.

Manual check (P3), on the phone: after Check In, wait for 12:00 IST (or change the windows in Attendance > Settings to include the current time): the big button turns blue **प्रेज़ेंस चेक** with a yellow banner. Do it: button goes back to Check Out. Do a second presence in the same window: not offered. Skip a window entirely and Check Out: the day shows in review (Admin page comes in P5).

### P4 done (2026-12-16, preview DB only, uncommitted)
Built: workers card on the supervisor home, roster page, rules + DB checks. Deviation: "Mark all present" fills only workers who have no mark yet (keeps Half/Absent already ticked). Admin edit of older dates and the monthly/trade report come with P5.

Manual check (P4), as the test supervisor: below the big button tap "जोड़ो / बदलो", add 3 workers (try the same name twice: refused). Back on home tick Present / Half / Absent, press "सब हाज़िर लगाओ", switch to "कल" and edit yesterday, tap a chosen button again to clear it. Remove a worker: he disappears from the list.

### P5 done (2026-12-16, preview DB only, uncommitted)
Built: Admin Today / Review / Month / Workers / Supervisors (+ Reset phone) / Sites / Settings, thumbnails, CSV exports. Deviations: CSV only (no XLSX dependency). Window and "missed" values on old days are computed with the CURRENT window settings. Admin cannot yet edit worker marks older than yesterday in the UI.

Manual check (P5), as Admin: **Today** shows the test supervisor's row with CI/PC/CO, flags and small selfies (tap one: full photo in a new tab). **Review**: Approve one, Reject one (reason is required), do a Manual entry for a day nobody tapped. **Month**: grid shows P/L/H/A..., Export CSV opens in Excel with Hindi names intact. **Workers**: totals by trade and contractor. **Supervisors > Edit > Reset phone**, then log in from another phone: it becomes the new registered phone.

### P6 + P7 done (2026-12-16, preview DB only, uncommitted)
Built: photo retention in the daily cron, rate limits (event route per user, login per IP, shared login), holidays list, Admin "My test", hardening, tests. Test counts: 638 unit/route tests pass; `scripts/tmp-e2e-attendance.ts` 64 DB checks pass on the preview DB and clean up after themselves. Deviations from the plan: CSV only (no XLSX); cron at 02:00 IST; no separate `mobile` column (mobile = username); GPS lives in `AttSiteGeo`; Admin cannot yet edit worker marks older than yesterday in the UI; the login per-IP cap is in-memory per server instance (best effort).

## 21. Manual test checklist (UAT). Nothing below has been run on a real phone yet
Setup (Admin, laptop): Attendance > Sites: stand on a site and press **Use current location** (or test indoors: it must refuse above 50 m accuracy). Supervisors: create a test supervisor (mobile + password, one site). Settings: set a presence window that includes the current time.
Supervisor, real Android (cheap) AND iPhone, Chrome/Safari, over mobile data:
1. Login with the mobile typed three ways (`98765 43210`, `+91 98765 43210`, `09876543210`). Only "Attendance" in the menu; typing /site-boq or /users in the URL does not open them.
2. Check In: 3 taps, camera opens by itself, green tick with time. Hindi text renders correctly (no boxes).
3. Permissions: deny camera (file-input fallback works), deny location (plain message, Retry works), allow after fixing in settings.
4. Airplane mode right after the photo: Retry works without taking the photo again; after the network is back there is exactly ONE event in Admin Today.
5. Presence Check in the open window (blue button, banner); not offered twice in the same window; skip a window and Check Out: day shows in Review with "Missed presence check".
6. Check In from outside the radius (or with a wrong site point): works, flagged "Outside site" in Admin.
7. Second phone, same login: blocked with "Ye aapka registered phone nahi hai". Admin: Supervisors > Reset phone, then the second phone works.
8. Workers: add 3, tick Present/Half/Absent, "सब हाज़िर लगाओ", edit yesterday, try to open an older day (not possible).
Admin: Today (cards, filters, thumbnails, tap opens full photo in a NEW TAB), Review (approve / reject with reason / manual entry), Month grid + CSV opens in Excel with Hindi names intact, Workers report + CSV, Holidays (add one, check in on it: "Holiday work").
Clean up afterwards: delete the test supervisor/workers/days (Supervisors page can deactivate; row deletion needs a DB script, ask Claude).

## 22. Needs human (final list)
- [ ] Real phone tests above (one cheap Android, one iPhone).
- [ ] Real GPS point for every site (someone standing on site).
- [ ] Confirm the B2 bucket is **private** (B2 console > Bucket Type) and that `attendance/` may live in it. Re-check the free limits of B2 before launch (not verified online this session).
- [ ] Real supervisor names, mobiles, sites; hand each their password in person.
- [ ] Consent wording from the company (placeholder text in the first-use screen).
- [ ] Tell supervisors: no incognito, do not clear browser data (else Admin must reset the phone).
- [ ] Owner yes to run both migrations on PROD (`20261216120000_attendance`, then `20261216150000_attendance_thumb`) BEFORE the code is pushed; then push (new-main = production deploy, needs a fresh yes); `CRON_SECRET` must exist on Vercel for the new cron.
- [ ] Decide: XLSX export (needs a new dependency) and an Admin screen to edit old worker marks, if wanted.

### Update 2026-12-17: Check Out confirm + nightly summary email
Check Out asks for confirmation before camera/GPS. The 02:00 IST cron now also emails Admin yesterday's summary to `AttSetting.summaryEmails` (Settings page, with a Test email button). Needs prod migration `20261217120000_attendance_summary` before the push, and `RESEND_API_KEY` / `EMAIL_FROM` on Vercel. Known limit: a night shift still open at 02:00 is not listed as "no checkout" until the cron closes it 14 h after check in.
