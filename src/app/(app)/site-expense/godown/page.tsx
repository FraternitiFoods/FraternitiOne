import { getGodownPage } from "@/lib/site-expense/data-godown";
import { GodownView } from "../_components/godown-view";

export default async function GodownPage() {
  return <GodownView data={await getGodownPage()} />;
}
