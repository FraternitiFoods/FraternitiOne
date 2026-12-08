import Link from "next/link";
import { forbidden } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon, FileDownIcon } from "lucide-react";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canEditSiteExpenseToken, canViewSiteExpenseToken } from "@/lib/permissions";
import { ensureSiteExpenseReady } from "@/lib/site-expense-data";
import { todayInIst, validateTokenDate } from "@/lib/site-expense-calc";
import { getToken } from "@/lib/site-expense-token-data";
import { PAY_COLS, shiftDay } from "@/lib/site-expense-token-calc";
import { parseTokenDate } from "@/lib/site-expense-token-input";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { money } from "../_components/format-money";
import { GivenForm } from "./_components/given-form";
import { SectionTable } from "./_components/section-table";

function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00.000Z`)
  );
}

/** Handoff section 11: one day's "send this money" list. Rows come from Entry Desk entries (Pay Type + Token date + section) and from lines typed here. */
export default async function TokenPage(props: PageProps<"/site-expense/token">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseToken(user)) forbidden();
  await ensureSiteExpenseReady();
  const canEdit = canEditSiteExpenseToken(user);

  const sp = await props.searchParams;
  const today = todayInIst();
  const date = parseTokenDate(sp.date, today);
  const token = await getToken(date);
  const { view, payLabels, sectionLabels } = token;

  const link = (d: string) => `/site-expense/token?date=${d}`;
  const prev = shiftDay(date, -1);
  const next = shiftDay(date, 1);
  const canPrev = validateTokenDate(prev, today) === null;
  const canNext = validateTokenDate(next, today) === null;
  const empty = view.rowCount === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Expense"
        subtitle="The day's list of money to send."
        isFranchisee={false}
        action={
          <Button nativeButton={false} variant="outline" render={<a href={`/api/site-expense/token/${date}/pdf`} target="_blank" rel="noreferrer" />}>
            <FileDownIcon /> PDF / print
          </Button>
        }
      />
      <SiteExpenseSubNav active="token" />

      {/* Date bar: previous / next day, a date picker, back to today. */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex items-center gap-1">
          {canPrev ? (
            <Button nativeButton={false} size="icon" variant="outline" aria-label="Previous day" render={<Link href={link(prev)} />}>
              <ChevronLeftIcon />
            </Button>
          ) : (
            <Button size="icon" variant="outline" aria-label="Previous day" disabled>
              <ChevronLeftIcon />
            </Button>
          )}
          {canNext ? (
            <Button nativeButton={false} size="icon" variant="outline" aria-label="Next day" render={<Link href={link(next)} />}>
              <ChevronRightIcon />
            </Button>
          ) : (
            <Button size="icon" variant="outline" aria-label="Next day" disabled>
              <ChevronRightIcon />
            </Button>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold sm:text-lg">{longDate(date)}</div>
          {date === today && <div className="text-xs text-muted-foreground">Today</div>}
        </div>
        <form method="get" className="flex items-center gap-2">
          <Input type="date" name="date" defaultValue={date} min="2020-01-01" aria-label="Open another day" className="w-40" />
          <Button type="submit" size="sm" variant="outline">
            Open
          </Button>
          {date !== today && (
            <Button nativeButton={false} size="sm" variant="ghost" render={<Link href="/site-expense/token" />}>
              Today
            </Button>
          )}
        </form>
      </div>

      {token.missingPayType > 0 && (
        <p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          {token.missingPayType} {token.missingPayType === 1 ? "entry has" : "entries have"} this Token date but no Pay Type yet, so
          {token.missingPayType === 1 ? " it is" : " they are"} not on the token. Set the Pay Type in the Entry Desk.
        </p>
      )}

      {/* The numbers that matter. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Requested" value={<span className="text-2xl tabular-nums sm:text-3xl">{money(view.grand.requestedTotal)}</span>} caption={`${view.rowCount} ${view.rowCount === 1 ? "line" : "lines"}`} />
        <StatCard label="Given" value={<span className="text-2xl tabular-nums sm:text-3xl">{money(view.grand.givenTotal)}</span>} />
        <StatCard
          label="Balance"
          value={<span className="text-2xl tabular-nums sm:text-3xl">{money(view.grand.balance)}</span>}
          caption="Requested minus given"
          className="ring-2 ring-foreground/25"
        />
      </div>

      {canEdit && <GivenForm date={date} />}

      {empty && (
        <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">
          Nothing on this token yet. Entries show up here once Accounts give them a Pay Type, this Token date and a section in the Entry Desk. You can also add vendor and misc lines below.
        </p>
      )}

      <div className="space-y-6">
        {view.sections.map((section) => (
          <SectionTable key={section.section} view={section} label={sectionLabels[section.section]} payLabels={payLabels} canEdit={canEdit} date={date} />
        ))}
      </div>

      {/* Grand totals per column, then overall. */}
      <section className="overflow-hidden rounded-xl bg-card ring-2 ring-foreground/20">
        <div className="border-b border-foreground/10 bg-foreground/5 px-4 py-3 text-sm font-semibold">Grand total</div>
        <div className="grid grid-cols-3 divide-x divide-foreground/10">
          {PAY_COLS.map((c) => (
            <div key={c} className="p-4">
              <div className="text-xs font-medium text-muted-foreground">{payLabels[c]}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">{money(view.grand.requested[c])}</div>
              <div className="text-xs text-muted-foreground">Given {money(view.grand.given[c])}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-foreground/10 bg-foreground/5 px-4 py-3 text-sm">
          <span>
            Requested <b className="tabular-nums">{money(view.grand.requestedTotal)}</b>
          </span>
          <span>
            Given <b className="tabular-nums">{money(view.grand.givenTotal)}</b>
          </span>
          <span>
            Balance <b className="tabular-nums">{money(view.grand.balance)}</b>
          </span>
        </div>
      </section>
    </div>
  );
}
