import type { Metadata } from "next";
import { Domine, Nunito_Sans } from "next/font/google";
import "./tulsi.css";

const domine = Domine({ variable: "--font-domine", subsets: ["latin"] });
const nunito = Nunito_Sans({ variable: "--font-nunito", subsets: ["latin"] });

// Always render per request: auth and "not configured" must never be frozen at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tulsi Earnings",
  description: "Tulsi Earnings",
  robots: { index: false, follow: false },
};

export default function TulsiLayout({ children }: { children: React.ReactNode }) {
  return <div className={`tulsi ${domine.variable} ${nunito.variable}`}>{children}</div>;
}
