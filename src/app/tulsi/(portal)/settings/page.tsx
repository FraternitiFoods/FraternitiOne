import { requireTulsiUser } from "@/lib/tulsi/auth";
import { logoutAction } from "../../actions";
import { PageHeader } from "../../_components/ui";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const user = await requireTulsiUser();
  return (
    <>
      <PageHeader title="Profile and alerts" subtitle="Choose what you want to hear about" />
      <SettingsForm user={user} />
      <form action={logoutAction}>
        <button className="rounded-[10px] border border-(--t-green) px-4 py-2 text-[13px] font-bold">Sign out</button>
      </form>
    </>
  );
}
