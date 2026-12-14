import { db } from "@/lib/db";
import { SetupView } from "../_components/setup-view";

export default async function SetupPage() {
  const [sites, cats] = await Promise.all([
    db.siteExpSite.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.siteExpCategory.findMany({ orderBy: [{ groupName: "asc" }, { sortOrder: "asc" }], select: { name: true, groupName: true } }),
  ]);
  const groups = [...new Set(cats.map((c) => c.groupName))];
  return <SetupView sites={sites} groups={groups} categories={cats} />;
}
