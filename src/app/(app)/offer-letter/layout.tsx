import type { ReactNode } from "react";
import { requireOfferLetterUser } from "@/lib/offer-letter/access";

export default async function OfferLetterLayout({ children }: { children: ReactNode }) {
  await requireOfferLetterUser();
  return <div>{children}</div>;
}
