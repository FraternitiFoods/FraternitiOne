import { getHealthPage } from "@/lib/site-expense/data-health";
import { HealthView } from "../_components/health-view";

export default async function HealthPage() {
  return <HealthView data={await getHealthPage()} />;
}
