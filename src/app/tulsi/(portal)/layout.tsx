import { isTulsiConfigured } from "@/lib/tulsi/db";
import { requireTulsiUser } from "@/lib/tulsi/auth";
import { BottomNav, MobileHeader, Sidebar } from "../_components/nav";
import { NotConfigured } from "../_components/not-configured";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  if (!isTulsiConfigured()) return <NotConfigured />;
  await requireTulsiUser(); // authoritative server-side check; proxy does not guard /tulsi
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <MobileHeader />
        <main className="mx-auto max-w-[1100px] px-4 pb-24 pt-4 md:px-8 md:pb-10 md:pt-7">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
