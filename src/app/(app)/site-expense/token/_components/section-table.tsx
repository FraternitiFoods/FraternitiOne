import { PlusIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { givenFieldName } from "@/lib/site-expense-token-input";
import {
  MANUAL_SECTIONS,
  PAY_COLS,
  balanceOf,
  isTokenPaid,
  totalOf,
  type PayCol,
  type TokenRow,
  type TokenSectionView,
  type Totals,
} from "@/lib/site-expense-token-calc";
import { money } from "../../_components/format-money";
import { GIVEN_FORM_ID } from "./given-form-id";
import { LineDialog } from "./line-dialog";
import { DeleteLineButton } from "./delete-line-button";

const num = (v: number) => (v === 0 ? <span className="text-muted-foreground/40">–</span> : money(v));

function Balance({ value }: { value: number }) {
  return <span className={cn("font-medium", value < 0 && "text-destructive", value === 0 && "text-muted-foreground")}>{value === 0 ? "–" : money(value)}</span>;
}

function TotalsCells({ t, bold }: { t: Totals; bold?: boolean }) {
  return (
    <>
      {PAY_COLS.map((c) => (
        <TableCell key={`r${c}`} className={cn("text-right tabular-nums", bold && "font-semibold")}>{num(t.requested[c])}</TableCell>
      ))}
      {PAY_COLS.map((c) => (
        <TableCell key={`g${c}`} className={cn("text-right tabular-nums", bold && "font-semibold")}>{num(t.given[c])}</TableCell>
      ))}
      <TableCell className="text-right tabular-nums"><Balance value={t.balance} /></TableCell>
    </>
  );
}

function RowView({
  row,
  canEdit,
  showSiteInfo,
  date,
  payLabels,
  sectionLabel,
}: {
  row: TokenRow;
  canEdit: boolean;
  showSiteInfo: boolean;
  date: string;
  payLabels: Record<PayCol, string>;
  sectionLabel: string;
}) {
  const requestedTotal = totalOf(row.requested);
  const givenTotal = totalOf(row.given);
  const paid = isTokenPaid(requestedTotal, givenTotal);
  const detail = [
    showSiteInfo ? row.siteName : null,
    row.kind === "LINE" ? row.location : null,
    row.kind === "LINE" && row.date && row.date !== date ? formatDate(row.date) : null,
  ].filter(Boolean);

  return (
    <TableRow>
      <TableCell className="max-w-72 min-w-44 whitespace-normal">
        <div className="flex flex-wrap items-center gap-x-2">
          <span>{row.particulars}</span>
          {paid && <span className="rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">Paid</span>}
          {row.kind === "EXPENSE" && <span className="rounded-full bg-foreground/10 px-1.5 text-[10px] text-muted-foreground">From entry</span>}
        </div>
        {detail.length > 0 && <div className="text-xs text-muted-foreground">{detail.join(" · ")}</div>}
        {row.kind === "LINE" && canEdit && (
          <div className="mt-0.5 flex gap-1">
            <LineDialog
              date={date}
              section={row.section}
              sectionLabel={sectionLabel}
              payLabels={payLabels}
              line={{ id: row.id, date: row.date, location: row.location, particulars: row.particulars, requested: row.requested }}
              trigger={<Button type="button" size="xs" variant="ghost">Edit</Button>}
            />
            <DeleteLineButton lineId={row.id} />
          </div>
        )}
      </TableCell>
      {PAY_COLS.map((c) => (
        <TableCell key={`r${c}`} className="text-right tabular-nums">{num(row.requested[c])}</TableCell>
      ))}
      {PAY_COLS.map((c) => (
        <TableCell key={`g${c}`} className="text-right">
          {canEdit ? (
            <input
              form={GIVEN_FORM_ID}
              name={givenFieldName(row.key, c)}
              defaultValue={row.given[c] ? String(row.given[c]) : ""}
              inputMode="decimal"
              placeholder="0"
              autoComplete="off"
              aria-label={`Given ${payLabels[c]} for ${row.particulars}`}
              className="h-7 w-20 rounded-md border border-input bg-transparent px-1.5 text-right text-xs tabular-nums outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 dark:bg-input/30"
            />
          ) : (
            <span className="tabular-nums">{num(row.given[c])}</span>
          )}
        </TableCell>
      ))}
      <TableCell className="text-right tabular-nums"><Balance value={balanceOf(row.requested, row.given)} /></TableCell>
    </TableRow>
  );
}

/**
 * One of the three Token sections as a card: a header with the section name,
 * its table (Requested A/B/P, Given A/B/P, Balance), group subtotals for the
 * Site section, and the section totals. Vendor / Other sections get an "Add
 * line" button. Pay Type labels come in as props; A / B / P have no built-in meaning.
 */
export function SectionTable({
  view,
  label,
  payLabels,
  canEdit,
  date,
}: {
  view: TokenSectionView;
  label: string;
  payLabels: Record<PayCol, string>;
  canEdit: boolean;
  date: string;
}) {
  const manual = (MANUAL_SECTIONS as readonly string[]).includes(view.section);
  const rowProps = { canEdit, date, payLabels, sectionLabel: label };

  return (
    <section className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex items-center justify-between gap-3 border-b border-foreground/10 bg-foreground/5 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">{label}</h2>
          <p className="text-xs text-muted-foreground">
            {view.rows.length} {view.rows.length === 1 ? "line" : "lines"} · Balance {money(view.totals.balance)}
          </p>
        </div>
        {manual && canEdit && (
          <LineDialog
            date={date}
            section={view.section}
            sectionLabel={label}
            payLabels={payLabels}
            trigger={
              <Button type="button" size="sm" variant="outline">
                <PlusIcon /> Add line
              </Button>
            }
          />
        )}
      </div>

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead rowSpan={2} className="align-bottom">Particulars</TableHead>
            <TableHead colSpan={3} className="border-b-0 text-center text-xs">Requested</TableHead>
            <TableHead colSpan={3} className="border-b-0 text-center text-xs">Given</TableHead>
            <TableHead rowSpan={2} className="text-right align-bottom">Balance</TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {PAY_COLS.map((c) => (
              <TableHead key={`r${c}`} className="text-right">{payLabels[c]}</TableHead>
            ))}
            {PAY_COLS.map((c) => (
              <TableHead key={`g${c}`} className="text-right">{payLabels[c]}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {view.rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                {manual
                  ? canEdit
                    ? "Nothing here yet. Use “Add line” to type one."
                    : "Nothing here."
                  : "Entries appear here when Accounts set a Pay Type, this Token date and the Site section in the Entry Desk."}
              </TableCell>
            </TableRow>
          )}

          {view.section === "SITE"
            ? view.siteGroups.map((g) => [
                <TableRow key={`s-${g.siteId}`} className="bg-foreground/[0.04] font-semibold hover:bg-foreground/[0.04]">
                  <TableCell>{g.siteName}</TableCell>
                  <TotalsCells t={g.totals} bold />
                </TableRow>,
                ...g.people.flatMap((p) => [
                  <TableRow key={`p-${g.siteId}-${p.name}`} className="hover:bg-transparent">
                    <TableCell className="pl-6 text-xs font-medium text-muted-foreground">{p.name}</TableCell>
                    <TotalsCells t={p.totals} />
                  </TableRow>,
                  ...p.rows.map((r) => <RowView key={r.key} row={r} showSiteInfo={false} {...rowProps} />),
                ]),
              ])
            : view.rows.map((r) => <RowView key={r.key} row={r} showSiteInfo {...rowProps} />)}

          <TableRow className="border-t-2 bg-foreground/5 hover:bg-foreground/5">
            <TableCell className="font-semibold">{label} total</TableCell>
            <TotalsCells t={view.totals} bold />
          </TableRow>
        </TableBody>
      </Table>
    </section>
  );
}
