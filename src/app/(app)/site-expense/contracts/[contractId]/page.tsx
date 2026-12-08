import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { FileTextIcon } from "lucide-react";
import { requireSiteExpenseUser } from "@/lib/site-expense-access";
import { canDeleteSiteExpenseContract, canEditSiteExpenseContracts, canViewSiteExpenseContracts } from "@/lib/permissions";
import { getContractDetail } from "@/lib/site-expense-contract-data";
import { todayInIst } from "@/lib/site-expense-calc";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SiteExpenseSubNav } from "../../_components/sub-nav";
import { money } from "../../_components/format-money";
import { ContractDialog } from "../_components/contract-dialog";
import { DeleteContractButton } from "../_components/delete-contract-button";
import { PaidBar, StatusBadge } from "../_components/contracts-table";

const big = (v: React.ReactNode) => <span className="text-2xl tabular-nums sm:text-3xl">{v}</span>;

/** One contract: the numbers, the signed letter, and every entry tagged to it. */
export default async function ContractDetailPage(props: PageProps<"/site-expense/contracts/[contractId]">) {
  const user = await requireSiteExpenseUser();
  if (!canViewSiteExpenseContracts(user)) forbidden();

  const { contractId } = await props.params;
  const detail = await getContractDetail(contractId);
  if (!detail) notFound();
  const { contract: c, expenses } = detail;

  return (
    <div className="space-y-6">
      <PageHeader title={`${c.code} · ${c.contractorName}`} subtitle={`${c.siteName} · ${formatDate(c.date)}`} isFranchisee={false} />
      <SiteExpenseSubNav active="contracts" />
      <Link href="/site-expense/contracts" className="inline-block text-sm text-muted-foreground hover:text-foreground">
        ← All contracts
      </Link>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Agreed price" value={big(money(c.agreedPrice))} />
        <StatCard label="Paid to date" value={big(money(c.paid))} caption={`${c.entries} ${c.entries === 1 ? "entry" : "entries"}`} />
        <StatCard label="Balance" value={big(money(c.balance))} className="ring-2 ring-foreground/25" captionClassName={c.balance < 0 ? "text-destructive" : undefined} caption={c.balance < 0 ? "Paid more than the agreed price" : undefined} />
        <StatCard label="Progress" value={<div className="py-1.5"><PaidBar pct={c.pct} /></div>} caption={<StatusBadge status={c.status} overpaid={c.overpaid} />} />
      </div>

      <section className="space-y-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="text-sm font-semibold">Scope of work</h2>
        <p className="text-sm whitespace-pre-wrap">{c.scope}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-sm">
          {c.hasLetter ? (
            <a href={`/api/site-expense/contracts/${c.id}/letter`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
              <FileTextIcon className="size-4" /> Signed letter{c.letterName ? `: ${c.letterName}` : ""}
            </a>
          ) : (
            <span className="text-muted-foreground">No signed letter uploaded yet.</span>
          )}
          {c.enteredBy && <span className="text-muted-foreground">Entered by {c.enteredBy}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {canEditSiteExpenseContracts(user) && (
            <ContractDialog
              sites={[]}
              today={todayInIst()}
              contract={{ id: c.id, code: c.code, date: c.date, siteName: c.siteName, contractorName: c.contractorName, scope: c.scope, agreedPrice: c.agreedPrice, hasLetter: c.hasLetter, letterName: c.letterName }}
              trigger={<Button size="sm" variant="outline">Edit contract</Button>}
            />
          )}
          {canDeleteSiteExpenseContract(user) && <DeleteContractButton contractId={c.id} redirectTo="/site-expense/contracts" />}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold tracking-wide uppercase">Entries tagged to this contract</h2>
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Date</TableHead>
                <TableHead>Particulars</TableHead>
                <TableHead>Filled by</TableHead>
                <TableHead>Approved</TableHead>
                <TableHead className="text-right">Amount paid</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                    Nothing paid yet. In the Entry Desk, open an entry of this site and pick this contractor.
                  </TableCell>
                </TableRow>
              )}
              {expenses.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(e.expenseDate)}</TableCell>
                  <TableCell className="whitespace-normal">{e.particulars}</TableCell>
                  <TableCell>{e.filledBy}</TableCell>
                  <TableCell className="text-xs">{e.ticks > 0 ? `${e.ticks} tick${e.ticks === 1 ? "" : "s"}` : "Pending"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">{money(e.amountPaid)}</TableCell>
                </TableRow>
              ))}
              {expenses.length > 0 && (
                <TableRow className="border-t-2 bg-foreground/5 font-semibold hover:bg-foreground/5">
                  <TableCell colSpan={4}>Paid to date</TableCell>
                  <TableCell className="text-right tabular-nums">{money(c.paid)}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
