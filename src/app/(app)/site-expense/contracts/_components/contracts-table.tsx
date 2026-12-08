import Link from "next/link";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { CONTRACT_STATUS_LABELS } from "@/lib/site-expense-contract-calc";
import type { ContractRow } from "@/lib/site-expense-contract-data";
import { money } from "../../_components/format-money";

export function StatusBadge({ status, overpaid }: { status: ContractRow["status"]; overpaid: boolean }) {
  return (
    <Badge
      variant={status === "FULLY_PAID" ? "default" : status === "IN_PROGRESS" ? "secondary" : "outline"}
      className={cn(overpaid && "bg-destructive/15 text-destructive")}
    >
      {overpaid ? "Overpaid" : CONTRACT_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Paid as a bar plus the %. */
export function PaidBar({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-foreground/10" role="presentation">
        <div className={cn("h-full rounded-full", pct > 100 ? "bg-destructive" : "bg-foreground/70")} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="text-xs tabular-nums">{pct}%</span>
    </div>
  );
}

/** The contracts list, used on the Contracts page and on a site's Contracts tab. */
export function ContractsTable({ rows, showSite }: { rows: ContractRow[]; showSite: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>ID</TableHead>
            <TableHead>Date</TableHead>
            {showSite && <TableHead>Site</TableHead>}
            <TableHead>Contractor</TableHead>
            <TableHead className="text-right">Agreed price</TableHead>
            <TableHead className="text-right">Paid to date</TableHead>
            <TableHead className="text-right">Balance</TableHead>
            <TableHead>% paid</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={showSite ? 9 : 8} className="py-10 text-center text-sm text-muted-foreground">
                No contracts to show.
              </TableCell>
            </TableRow>
          )}
          {rows.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium whitespace-nowrap">
                <Link href={`/site-expense/contracts/${c.id}`} className="underline-offset-2 hover:underline">
                  {c.code}
                </Link>
              </TableCell>
              <TableCell className="whitespace-nowrap">{formatDate(c.date)}</TableCell>
              {showSite && (
                <TableCell>
                  <Link href={`/site-expense/sites/${c.siteId}`} className="underline-offset-2 hover:underline">
                    {c.siteName}
                  </Link>
                </TableCell>
              )}
              <TableCell className="max-w-56 whitespace-normal">
                <div className="font-medium">{c.contractorName}</div>
                <div className="line-clamp-2 text-xs text-muted-foreground">{c.scope}</div>
              </TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">{money(c.agreedPrice)}</TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">{money(c.paid)}</TableCell>
              <TableCell className={cn("text-right whitespace-nowrap tabular-nums", c.balance < 0 && "font-medium text-destructive")}>{money(c.balance)}</TableCell>
              <TableCell><PaidBar pct={c.pct} /></TableCell>
              <TableCell><StatusBadge status={c.status} overpaid={c.overpaid} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
