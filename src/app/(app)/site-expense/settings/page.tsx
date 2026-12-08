import { requireSiteExpenseAdmin } from "@/lib/site-expense-access";
import { ensureSiteExpenseReady, getSiteExpenseSettings } from "@/lib/site-expense-data";
import { FIXED_VALUE_KINDS, OPTION_KIND_LABELS, PAYER_SITE_SUPERVISOR } from "@/lib/site-expense-seed";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SiteExpenseSubNav } from "../_components/sub-nav";
import { CategoryDialog, type EditableCategory } from "./_components/category-dialog";
import { FORM_GROUP_LABELS } from "./_components/form-group-labels";
import { SlotRow } from "./_components/slot-row";
import { OptionList } from "./_components/option-lists";
import { SiteAccessManager } from "./_components/site-access";

const OPTION_HINTS = {
  PAYER: "Shown in the Who paid? dropdown. “Site Supervisor” is the payer who gets reimbursed, so it stays on.",
  MODE: "Shown in the Mode of payment dropdown.",
  PAY_TYPE: "The three Pay Type columns (A, B, P) on the Token. Only the labels can change.",
  TOKEN_SECTION: "The three sections of a day's Token. Only the labels can change.",
} as const;

const OPTION_KINDS = ["PAYER", "MODE", "PAY_TYPE", "TOKEN_SECTION"] as const;

/** Handoff section 5 / phase 1: categories, approver slots, option lists (+ which sites a supervisor can use). Admin only. */
export default async function SiteExpenseSettingsPage() {
  await requireSiteExpenseAdmin();
  await ensureSiteExpenseReady();
  const { categories, slots, options, users, sites, access } = await getSiteExpenseSettings();

  // Categories arrive sorted by sortOrder, so groups appear in their intended order.
  const groups = new Map<string, typeof categories>();
  for (const c of categories) {
    const bucket = groups.get(c.mainGroup);
    if (bucket) bucket.push(c);
    else groups.set(c.mainGroup, [c]);
  }
  const groupNames = [...groups.keys()];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Site Expense"
        subtitle="Categories, approvers and option lists."
        isFranchisee={false}
      />
      <SiteExpenseSubNav active="settings" />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Categories</h2>
            <p className="text-xs text-muted-foreground">
              {categories.length} categories in {groupNames.length} groups. Switching one off hides it from new
              entries; old entries keep it.
            </p>
          </div>
          <CategoryDialog groups={groupNames} trigger={<Button size="sm">Add category</Button>} />
        </div>
        <div className="space-y-4">
          {[...groups.entries()].map(([group, items]) => (
            <div key={group} className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              <div className="border-b border-foreground/10 bg-foreground/5 px-4 py-2 text-sm font-medium">{group}</div>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Name</TableHead>
                    <TableHead>Form list</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium whitespace-normal">{c.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {FORM_GROUP_LABELS[c.formGroup as keyof typeof FORM_GROUP_LABELS]}
                      </TableCell>
                      <TableCell>
                        <Badge variant={c.isActive ? "secondary" : "outline"}>{c.isActive ? "Active" : "Off"}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <CategoryDialog
                          category={c as EditableCategory}
                          groups={groupNames}
                          trigger={
                            <Button size="xs" variant="ghost">
                              Edit
                            </Button>
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold">Approver slots</h2>
          <p className="text-xs text-muted-foreground">
            Three ticks on every expense. Rename a slot, and link the user who is allowed to tick it. No names or
            emails are fixed in the code.
          </p>
        </div>
        <div className="space-y-3">
          {slots.map((s) => (
            <SlotRow key={s.id} slot={s} users={users} />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold">Option lists</h2>
          <p className="text-xs text-muted-foreground">The dropdown choices used on expenses and the Token.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {OPTION_KINDS.map((kind) => (
            <OptionList
              key={kind}
              kind={kind}
              title={OPTION_KIND_LABELS[kind]}
              hint={OPTION_HINTS[kind]}
              options={options.filter((o) => o.kind === kind)}
              canAdd={!FIXED_VALUE_KINDS.includes(kind)}
              alwaysOnValues={
                FIXED_VALUE_KINDS.includes(kind) ? "all" : kind === "PAYER" ? [PAYER_SITE_SUPERVISOR] : []
              }
            />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold">Supervisor site access</h2>
          <p className="text-xs text-muted-foreground">
            Which sites a supervisor can enter expenses for. Admins always see every site. Not used until supervisors
            get access to this module.
          </p>
        </div>
        <SiteAccessManager
          users={users}
          sites={sites}
          access={access.map((a) => ({
            id: a.id,
            userName: a.user.name,
            userEmail: a.user.email,
            siteName: a.site.name,
          }))}
        />
      </section>
    </div>
  );
}
