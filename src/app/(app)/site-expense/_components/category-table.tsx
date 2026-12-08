"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CategoryReport } from "@/lib/site-expense-report-calc";
import { money } from "./format-money";

/**
 * Category-wise table: main categories that expand to their sub-categories
 * (handoff section 9). With a site selected, two more columns show that site's
 * paid amount and its share of the site's spend.
 */
export function CategoryTable({ report, siteName }: { report: CategoryReport; siteName?: string | null }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const hasSite = !!siteName;
  const allOpen = open.size === report.groups.length && report.groups.length > 0;

  const toggle = (group: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });

  if (report.groups.length === 0) {
    return <p className="rounded-xl bg-card p-8 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">No entries yet.</p>;
  }

  const left = (v: number) => <span className={cn(v > 0 && "font-medium")}>{money(v)}</span>;

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <Button type="button" size="xs" variant="ghost" onClick={() => setOpen(allOpen ? new Set() : new Set(report.groups.map((g) => g.mainGroup)))}>
          {allOpen ? "Collapse all" : "Expand all"}
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Total paid</TableHead>
              <TableHead className="text-right">Total received</TableHead>
              <TableHead className="text-right">Balance to reimburse</TableHead>
              <TableHead className="text-right">Entries</TableHead>
              <TableHead className="text-right">% of total</TableHead>
              {hasSite && <TableHead className="text-right">{siteName}: paid</TableHead>}
              {hasSite && <TableHead className="text-right">% of site</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.groups.map((g) => {
              const expanded = open.has(g.mainGroup);
              return [
                <TableRow key={g.mainGroup} className="bg-foreground/[0.03] font-medium">
                  <TableCell className="whitespace-normal">
                    <button
                      type="button"
                      onClick={() => toggle(g.mainGroup)}
                      aria-expanded={expanded}
                      className="flex items-center gap-1.5 text-left"
                    >
                      {expanded ? <ChevronDownIcon className="size-4 shrink-0" /> : <ChevronRightIcon className="size-4 shrink-0" />}
                      {g.mainGroup}
                    </button>
                  </TableCell>
                  <TableCell className="text-right">{money(g.paid)}</TableCell>
                  <TableCell className="text-right">{money(g.received)}</TableCell>
                  <TableCell className="text-right">{left(g.left)}</TableCell>
                  <TableCell className="text-right">{g.count}</TableCell>
                  <TableCell className="text-right">{g.pct}%</TableCell>
                  {hasSite && <TableCell className="text-right">{money(g.sitePaid)}</TableCell>}
                  {hasSite && <TableCell className="text-right">{g.sitePct}%</TableCell>}
                </TableRow>,
                ...(expanded
                  ? g.rows.map((r) => (
                      <TableRow key={`${g.mainGroup}/${r.categoryId ?? "none"}`}>
                        <TableCell className="pl-9 whitespace-normal text-muted-foreground">{r.name}</TableCell>
                        <TableCell className="text-right">{money(r.paid)}</TableCell>
                        <TableCell className="text-right">{money(r.received)}</TableCell>
                        <TableCell className="text-right">{left(r.left)}</TableCell>
                        <TableCell className="text-right">{r.count}</TableCell>
                        <TableCell className="text-right">{r.pct}%</TableCell>
                        {hasSite && <TableCell className="text-right">{money(r.sitePaid)}</TableCell>}
                        {hasSite && <TableCell className="text-right">{r.sitePct}%</TableCell>}
                      </TableRow>
                    ))
                  : []),
              ];
            })}
            <TableRow className="border-t-2 bg-foreground/5 font-semibold hover:bg-foreground/5">
              <TableCell>Total</TableCell>
              <TableCell className="text-right">{money(report.totals.paid)}</TableCell>
              <TableCell className="text-right">{money(report.totals.received)}</TableCell>
              <TableCell className="text-right">{money(report.totals.left)}</TableCell>
              <TableCell className="text-right">{report.totals.count}</TableCell>
              <TableCell className="text-right">{report.totals.paid > 0 ? "100%" : "0%"}</TableCell>
              {hasSite && <TableCell className="text-right">{money(report.totals.sitePaid)}</TableCell>}
              {hasSite && <TableCell className="text-right">{report.totals.sitePaid > 0 ? "100%" : "0%"}</TableCell>}
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
