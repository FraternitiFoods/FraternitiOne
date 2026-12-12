import { PageHeader } from "@/components/page-header";
import { getCompanySuggestions } from "@/lib/offer-letter/data";
import { OfferLetterForm } from "../_components/offer-letter-form";

export default async function NewOfferLetterPage() {
  const suggestions = await getCompanySuggestions();
  return (
    <div>
      <PageHeader title="New offer letter" subtitle="Fill the form. The letter on the right updates as you type." isFranchisee={false} />
      <OfferLetterForm suggestions={suggestions} />
    </div>
  );
}
