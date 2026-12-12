import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listOfferLetters } from "@/lib/offer-letter/data";
import { formatIndianNumber, formatLetterDate, positionLabel } from "@/lib/offer-letter/format";
import { cn } from "cn";
import { DownloadButton } from "./_components/download-button";

function madeOn(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return formatLetterDate(parts);
}

export default async function OfferLetterPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await props.searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 60);
  const page = Math.max(1, Math.floor(Number(typeof sp.page === "string" ? sp.page : "1")) || 1);
  const { rows, total, pageCount } = await listOfferLetters(q, page);
  const pageHref = (p: number) => `/offer-letter?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) }).toString()}`;

  return (
    <div>
      <PageHeader
        title="Offer Letter"
        subtitle="Make an offer letter, check it on screen, and download the PDF."
        isFranchisee={false}
        action={
          <Link href="/offer-letter/new" className={cn(buttonVariants({ size: "lg" }), "h-10 px-4 text-base")}>
            New offer letter
          </Link>
        }
      />

      <form className="mb-4 flex max-w-md gap-2" action="/offer-letter">
        <Input name="q" defaultValue={q} placeholder="Search by candidate name" aria-label="Search by candidate name" className="h-10 text-base" />
        <Button type="submit" variant="outline" className="h-10 px-4 text-base">
          Search
        </Button>
      </form>

      {rows.length === 0 ? (
        <div className="rounded-xl bg-card p-8 text-center ring-1 ring-foreground/10">
          <p className="text-base text-muted-foreground">{q ? "No letters found for that name." : "No offer letters yet. Click “New offer letter” to make the first one."}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>City</TableHead>
                <TableHead>Reporting date</TableHead>
                <TableHead className="text-right">Salary</TableHead>
                <TableHead>Made by</TableHead>
                <TableHead>Made on</TableHead>
                <TableHead>Emailed</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.data.fullName}</TableCell>
                  <TableCell>{positionLabel(r.data.positionType, r.data.positionName)}</TableCell>
                  <TableCell>{r.data.city}</TableCell>
                  <TableCell>{formatLetterDate(r.data.reportingDate)}</TableCell>
                  <TableCell className="text-right">₹{formatIndianNumber(r.data.salary)}</TableCell>
                  <TableCell>{r.createdByName}</TableCell>
                  <TableCell>{madeOn(r.createdAt)}</TableCell>
                  <TableCell className="text-sm" title={r.sent ? `Sent to ${r.sent.to} by ${r.sent.by}` : undefined}>
                    {r.sent ? `Sent ${madeOn(r.sent.at)}` : <span className="text-muted-foreground">Not sent</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <DownloadButton data={r.data} />
                      <Link href={`/offer-letter/${r.id}/edit`} className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3 text-sm")}>
                        Edit
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pageCount > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm">
          {page > 1 && (
            <Link href={pageHref(page - 1)} className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3")}>
              Previous
            </Link>
          )}
          <span className="text-muted-foreground">
            Page {page} of {pageCount} ({total} letters)
          </span>
          {page < pageCount && (
            <Link href={pageHref(page + 1)} className={cn(buttonVariants({ variant: "outline" }), "h-9 px-3")}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
