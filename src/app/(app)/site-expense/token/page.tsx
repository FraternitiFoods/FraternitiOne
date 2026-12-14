import { getTokenPage } from "@/lib/site-expense/data-token";
import { TokenView } from "../_components/token-view";

export default async function TokenPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await props.searchParams;
  const data = await getTokenPage(typeof sp.day === "string" ? sp.day : undefined);
  return <TokenView key={data.day} data={data} />;
}
