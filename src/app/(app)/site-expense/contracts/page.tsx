import { getContractsPage } from "@/lib/site-expense/data-contracts";
import { ContractsView } from "../_components/contracts-view";

export default async function ContractsPage() {
  return <ContractsView data={await getContractsPage()} />;
}
