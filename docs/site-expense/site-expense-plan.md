# Site Expense module: plan (Phase 0 output)

Final home of this file after approval: `docs/site-expense/site-expense-plan.md` (copied verbatim, so work survives a cleared chat). Source of truth for behaviour: `docs/site-expense/site-expense-handoff.md`.

## Context
Fraterniti tracks site construction spend in a Google Sheet. We rebuild its behaviour as a new module "Site Expense" in Fraterniti One. The sheet is only a blueprint: no sync, no import, module starts empty, website is master. Branch `new-main`. No other module is touched except the shared sidebar/role files.

## Understanding (about 10 lines)
1. A supervisor fills one **Expense** (site, category, payer, amount, bill photo). It starts "pending".
2. Payer = Office: Received is auto-set = Paid, so nobody is owed. Payer = Site Supervisor: supervisor is owed until Accounts fills Received.
3. Left to reimburse = Paid - Received, per site and company-wide. Overview counts ALL entries.
4. Three approver slots (labels Yash / Karan Sir / Rohit Sir, each linked to a user) tick or untick. Any one tick = "approved". Colour: 0 ticks normal, 1-2 yellow, 3 green.
5. Site Budget counts APPROVED entries only (Expected vs Actual per category). Untick reverses it.
6. Accounts sets final Budget Category, Pay Type (A/B/P), Token date + section. That puts the entry on that day's Token.
7. Token = per-day "send this money" list (Site / Vendor-Contractors / Other-Misc), Requested vs Given in A/B/P, balance.
8. Contracts: agreed price, expenses tagged to a contract give Paid / Balance / %.
9. Godown: stock in / out. Stock Out creates a linked expense in the site ledger; edit/delete of the stock-out updates/removes it.
10. Everything is computed from the one Expense table, so totals always agree. Delete is Admin-only, soft, audited.

## Decisions taken from your answers
- **Roles: Admin only for now.** Role sets live in `src/lib/role-access.ts` (`SITE_EXPENSE_*_ROLES`), all = `["ADMIN"]` today. Widening later = edit those arrays (no migration, no new enum values). Server-side checks still follow the 5-role model (Admin/Supervisor/Approver/Accounts/Viewer) as separate `canXxx` functions in `permissions.ts`, so they are ready.
- **Files: Backblaze B2, private** (Site Tracker evidence pattern: presign, direct PUT, confirm, signed view). This deliberately deviates from D6 (Cloudinary is public-URL).
- **Supervisor site access: new small table** `SiteExpenseSiteAccess (userId, siteId)`, managed in Settings. Inactive while only Admin uses it (Admin sees all sites).
- **Approver slots: one user per slot, one user may hold several slots.** A user may tick only slots linked to them; server rejects others.

## Reuse from the repo
- **Site entity:** existing `Site` (`prisma/schema.prisma:222`, used by Site BOQ / Tracker / Ops BOQ). It fits (cuid id, `name`, `location`, `isActive`). NOT `DashboardSite` (name-linked only, no FK). Site creation: link to the existing flow (`createWebsiteSiteInTx` in `src/lib/dashboard-site-create.ts`, Dashboard "New site" action); Site Expense will not create sites itself.
- **Sidebar:** `NAV_ITEMS` in `src/components/app-sidebar.tsx` + `AppModule`/`canSeeModule` in `src/lib/role-access.ts`.
- **RBAC:** `role-access.ts` sets, `permissions.ts` `canXxx`, a new `requireSiteExpenseUser()` in `src/lib/site-expense-access.ts` (copy of `site-boq-access.ts`), per-module `forbidden.tsx`.
- **Audit:** `writeAuditEvent(tx, ...)` in `src/lib/audit.ts` (entity types e.g. `Expense`, `ExpenseApproval`, `Token`). Tick/untick log = AuditEvent rows (plus `ExpenseApproval` current state).
- **Uploads:** `src/lib/storage.ts` + `tracker-storage.ts` (dev local fallback), rules file modelled on `tracker-evidence-rules.ts`, client hook modelled on `use-evidence-upload.ts`, `image-resize.ts` to shrink phone photos first.
- **UI:** shadcn/base-ui components in `src/components/ui`, `PageHeader`, `StatCard`, `FilterSelect`, sonner toasts, hand-rolled SVG chart (`pie-chart.ts`; no chart lib, bar chart for 14-day view will be small SVG), sub-nav pattern from `site-boq/_components/sub-nav.tsx`.
- **Formatting:** `formatCurrency` (en-IN grouping), `formatDate`. No date library; none added.
- **Pattern:** pure logic in `src/lib/site-expense-*.ts` with `.test.ts` beside it; `*-input.ts` zod parsers; `*-data.ts` DB reads; Server Actions per page with `ActionState`.
- **Seed:** idempotent `ensureSiteExpenseCategories(db)` (like `ops-boq-ensure.ts`, `createMany skipDuplicates`), data constant in `site-expense-seed.ts`; run lazily from Settings/first load and from a script.

## Routes / folder layout
```
src/app/(app)/site-expense/
  layout? none (repo has none): each page renders <SiteExpenseSubNav/> + PageHeader
  page.tsx                Overview
  new/                    New Expense (mobile-first form)
  entry-desk/             Entry Desk
  sites/  sites/[siteId]/ Sites list, Site detail (Ledger | Budget | Contracts | Stock sent via ?tab=)
  token/                  Token (?date=)
  contracts/              Contracts
  godown/                 Godown (Items | In | Out | Site-wise)
  reports/                Reports
  settings/               Categories, approver slots, option lists, supervisor-site access
  forbidden.tsx  loading.tsx  _components/sub-nav.tsx
src/app/api/site-expense/files/{presign,confirm,[id]}   B2 upload + signed view
src/app/api/site-expense/token/[date]/pdf               Token PDF (pdf-lib, like PO PDF)
src/lib/site-expense-{access,data,calc,input,seed,files-rules,labels}.ts (+ .test.ts)
```
Labels in one file (`site-expense-labels.ts`) for later Hindi/Hinglish (D5).

## DB tables to add (all additive, one migration per phase that needs them)
Money = `Decimal(14,2)` rupees (repo convention; handoff allowed integer rupees, repo uses Decimal so I follow the repo). Ids cuid, PascalCase, no `@@map`, enums SCREAMING_SNAKE, prefixed `SiteExpense...` only where a name could clash.
- **Phase 1:** `ExpenseCategory` (mainGroup, name, sortOrder, formGroup enum, isActive), `ApproverSlot` (label, userId?, isActive, sortOrder), `ExpenseOption` (kind enum PAYER/MODE/PAY_TYPE/TOKEN_SECTION, value, label, sortOrder, isActive), `SiteExpenseSiteAccess`.
- **Phase 2:** `Expense` (per handoff section 12, plus `deletedAt`, `deletedById`), `ExpenseFile` (kind BILL/PROOF, storageKey, mimeType, sizeBytes...), `ExpenseApproval` (expenseId+slotId unique, approved, byId, at).
- **Phase 3:** `SiteBudgetInfo`, `SiteBudgetLine`.
- **Phase 5:** `ExpenseToken` (date unique), `ExpenseTokenLine`.
- **Phase 6:** `Contract`, `StockItem`, `StockIn`, `StockOut`.
Payer / mode / pay type / token section stored as strings validated against `ExpenseOption` (they are configurable, so not DB enums).
Derived values never stored (site totals, budget actuals, variance, contract paid, stock, KPIs).

## Phases and "done" (stop after each, wait for "go phase N")
Every phase ends with: `pnpm run typecheck && pnpm run lint && pnpm run test` (no new lint warnings), a dated entry in `plan.md` Progress log, a plain summary and a click-through checklist. No browser pass run unless you ask.
1. **Foundation.** Sidebar item, role sets, `requireSiteExpenseUser`, shell + sub-nav, empty pages, Phase-1 tables + migration, category seed (section 12), Settings (add/edit category, 3 approver slots, option lists, supervisor-site access). *Done:* Admin sees "Site Expense", opens every sub-page (empty state), edits a category, links the 3 slots to users.
2. **Expense core.** Form + B2 photo upload (required), ledger, Entry Desk + filters, approvals per slot (server-enforced), colouring, Budget Category, Received auto-rule, pay type/token fields, proof upload, Admin soft delete, audit. *Done:* submit at phone width, see it in Entry Desk + site ledger, tick slots, numbers update.
3. **Site budget.** Project info, Expected editing, approved-only actuals, variance, approved-bills list, add category. *Done:* approve changes the budget row at once; unapprove reverses.
4. **Overview + Reports.** KPI tiles, 14-day chart, category table, top 10, payer/mode splits, latest entries, site filter; category x site grid etc. *Done:* dashboard numbers equal sums of Entry Desk filters.
5. **Token.** Per-date page, 3 sections, A/B/P requested/given, balance, manual lines, PDF. 
6. **Contracts + Godown.** Contract paid/balance, tag on expenses, stock in/out, stock-out creates/updates/removes linked expense in one transaction, over-stock blocked, low-stock alert.
7. **Polish.** Empty/loading/error states, mobile pass, performance with ~60 sites / few thousand rows, a11y, copy.

## Conflicts / risks with the handoff
- **D6 (Cloudinary)** vs private bills: using B2 instead (your choice).
- **Roles:** handoff wants 5 roles; repo has no Supervisor/Approver/Viewer. Admin-only now, role sets ready to widen. Real multi-role use will need a decision on who is a "Supervisor" (candidates PROJECT_MANAGER / INTERIORS / OPERATIONS) before launch.
- **Two site lists:** `Site` and `DashboardSite` are only name-linked. New sites made from Dashboard create both; a BOQ-only site (`Site` created in Site BOQ) has no Dashboard twin. Site Expense uses `Site`, so BOQ-only sites will appear too. Filter by `isActive`.
- **Soft delete** has no precedent in the repo (it uses cascade/Restrict/isActive). Adding `deletedAt` on Expense only; every read must filter it (one shared `where` helper to avoid leaks into totals).
- **Stock Out <-> Expense link** must be transactional; deleting a linked expense directly from Entry Desk should be blocked (delete the stock-out instead).
- **"Approved = any one tick"** kept in a single function `isApproved(ticks)` in `site-expense-calc.ts`.
- **Concurrency:** two people editing Received / ticks at once: approvals are per-slot rows (no clobbering); Received edit uses last-write-wins with audit old/new values.
- **Next.js 16 breaking changes:** read `node_modules/next/dist/docs/` for route handlers, `PageProps`, `forbidden()` before coding each phase.
- **Prod:** each phase's migration is additive; applied to prod only via `scripts/prod-db.ts` after your yes in that chat, BEFORE pushing code. No push without a fresh yes.
- Handoff date rule: no far-future expense dates (validate in zod: not after today + 1 day, not before 2020).

## Assumptions (minor, tell me to change)
- Money stored as Decimal(14,2) rupees, shown with `formatCurrency` (en-IN).
- Entry Desk filters live in URL search params (like Site BOQ), server-rendered, paginated 50/page.
- Photo rules: jpeg/png/webp (+heic converted/rejected client-side by the resize step), 15 MB max each, max 10 per expense.
- Category seed runs idempotently; Admin edits never overwritten by re-seed (skip existing by name+group).
- "Silent N days" = days since last non-deleted expense date, threshold 7.
- Token PDF via pdf-lib (server), matching PO PDFs; no HTML print view.
- Charts are small hand-rolled SVG; no new dependency.
- Supervisor ledger view shows only their own entries (createdByUserId), per handoff.
- Contract ID `C-001` allocated inside a transaction with a max+1 lookup, unique constraint as the safety net.
- Tests: pure-logic Vitest only (`site-expense-calc`, `-input`, `-files-rules`, access); no DB-backed e2e unless you ask.

## Verification (per phase)
`pnpm run typecheck && pnpm run lint && pnpm run test`; state plainly that no browser pass was run; give a click-through checklist from handoff section 16 relevant to that phase; plan.md Progress log entry (changed / verified / not verified).

## Next step after approval
Copy this file to `docs/site-expense/site-expense-plan.md` (not allowed to write there in plan mode), then wait for "go phase 1".
