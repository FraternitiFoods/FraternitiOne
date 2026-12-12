import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCompanySuggestions, getOfferLetter } from "@/lib/offer-letter/data";
import { formFromLetter } from "@/lib/offer-letter/form";
import { OfferLetterForm } from "../../_components/offer-letter-form";

export default async function EditOfferLetterPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const [letter, suggestions] = await Promise.all([getOfferLetter(id), getCompanySuggestions()]);
  if (!letter) notFound();
  return (
    <div>
      <PageHeader title="Edit offer letter" subtitle="Change anything and download again. This updates the same letter." isFranchisee={false} />
      <OfferLetterForm suggestions={suggestions} letterId={id} initial={formFromLetter(letter.data)} sent={letter.sent} />
    </div>
  );
}
