import Image from "next/image";
import { redirect } from "next/navigation";
import { isTulsiConfigured } from "@/lib/tulsi/db";
import { getTulsiUser } from "@/lib/tulsi/auth";
import { NotConfigured } from "../_components/not-configured";
import { LoginForm } from "./login-form";

export default async function TulsiLoginPage() {
  if (!isTulsiConfigured()) return <NotConfigured />;
  if (await getTulsiUser()) redirect("/tulsi");
  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="flex flex-col items-center justify-center bg-(--t-dark) px-8 py-10 text-center text-(--t-card)">
        <Image src="/tulsi/logo.png" alt="Tulsi" width={180} height={180} className="rounded-full" priority />
        <h2 className="mt-8 max-w-sm text-[28px] leading-tight">See where every rupee of your share comes from</h2>
        <p className="mt-5 text-[14px] opacity-80">Royalty · New signups · Renewals · Payouts</p>
      </div>
      <div className="flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-[300px]">
          <h1 className="mb-4 text-[26px]">Participant sign in</h1>
          <LoginForm />
          <p className="mt-4 text-[12px] text-(--t-green) underline">Forgot password?</p>
          <p className="mt-1 text-[12px] text-[#5b665e]">Please contact your Tulsi representative.</p>
          <p className="mt-3 text-[11px] text-[#5b665e]">Design preview with sample data.</p>
        </div>
      </div>
    </div>
  );
}
