"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadOfferLetterPdf } from "@/lib/offer-letter/pdf-download";
import { saveOfferLetter } from "../actions";
import {
  FIELD_LIMITS,
  emptyForm,
  toLetterData,
  validateForm,
  withAcceptBy,
  withReportingDate,
  type FormField,
  type OfferLetterFormState,
} from "@/lib/offer-letter/form";
import { cn } from "cn";
import { LetterPreview } from "./letter-preview";

/** Past company/address pairs for the suggestion lists (filled from saved letters in a later phase). */
export type CompanySuggestion = { company: string; address: string };

const INPUT = "h-11 text-base";

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-base">{label}</Label>
      {children}
      {hint && !error && <p className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p className="text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function OfferLetterForm({
  suggestions = [],
  letterId = null,
  initial,
}: {
  suggestions?: CompanySuggestion[];
  /** Set when editing a saved letter. */
  letterId?: string | null;
  initial?: OfferLetterFormState;
}) {
  const [form, setForm] = useState<OfferLetterFormState>(() => initial ?? emptyForm());
  // Once saved, further clicks update the same letter instead of making a duplicate.
  const [savedId, setSavedId] = useState<string | null>(letterId);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const listId = useId();

  const errors = useMemo(() => validateForm(form), [form]);
  const liveData = useMemo(() => toLetterData(form), [form]);

  // The preview redraws shortly after typing stops, not on every key.
  const [previewData, setPreviewData] = useState(liveData);
  useEffect(() => {
    const t = setTimeout(() => setPreviewData(liveData), 400);
    return () => clearTimeout(t);
  }, [liveData]);

  const set = <K extends keyof OfferLetterFormState>(key: K, value: OfferLetterFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const err = (field: FormField) => (showErrors ? errors[field] : undefined);

  function pickCompany(value: string) {
    setForm((f) => {
      const match = suggestions.find((s) => s.company === value.trim().toUpperCase());
      return { ...f, company: value, footerAddress: match ? match.address : f.footerAddress };
    });
  }

  async function download() {
    setShowErrors(true);
    if (Object.keys(errors).length > 0) {
      toast.error("Some details are missing or wrong. Please check the red messages.");
      return;
    }
    setBusy(true);
    try {
      const saved = await saveOfferLetter(savedId, form);
      if (!saved.ok) {
        toast.error(saved.message);
        return;
      }
      setSavedId(saved.id);
      await downloadOfferLetterPdf(toLetterData(form));
      toast.success("Letter saved and PDF downloaded.");
    } catch {
      toast.error("The letter could not be saved or the PDF could not be made. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form
        className="space-y-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void download();
        }}
      >
        <Field label="Letter date" error={err("letterDate")}>
          <Input type="date" className={INPUT} value={form.letterDate} onChange={(e) => set("letterDate", e.target.value)} />
        </Field>

        <Field label="Candidate full name" error={err("fullName")}>
          <Input className={INPUT} maxLength={FIELD_LIMITS.fullName} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} />
        </Field>

        <Field label="Position" error={err("positionName")}>
          <div className="grid grid-cols-2 gap-2">
            {(["CHEF", "OTHER"] as const).map((type) => (
              <Button
                key={type}
                type="button"
                variant={form.positionType === type ? "default" : "outline"}
                className={cn("h-11 text-base")}
                aria-pressed={form.positionType === type}
                onClick={() => set("positionType", type)}
              >
                {type === "CHEF" ? "Chef" : "Other"}
              </Button>
            ))}
          </div>
          {form.positionType === "OTHER" && (
            <Input
              className={cn(INPUT, "mt-2")}
              placeholder="Position name, for example Captain"
              aria-label="Position name"
              maxLength={FIELD_LIMITS.positionName}
              value={form.positionName}
              onChange={(e) => set("positionName", e.target.value)}
            />
          )}
        </Field>

        <Field label="Outlet city" error={err("city")}>
          <Input className={INPUT} maxLength={FIELD_LIMITS.city} value={form.city} onChange={(e) => set("city", e.target.value)} />
        </Field>

        <Field label="Reporting date" error={err("reportingDate")}>
          <Input type="date" className={INPUT} value={form.reportingDate} onChange={(e) => setForm((f) => withReportingDate(f, e.target.value))} />
        </Field>

        <Field label="Accept by" error={err("acceptBy")} hint="Fills in from the reporting date. You can change it.">
          <Input type="date" className={INPUT} value={form.acceptBy} onChange={(e) => setForm((f) => withAcceptBy(f, e.target.value))} />
        </Field>

        <Field label="Monthly salary (in rupees)" error={err("salary")}>
          <Input className={INPUT} inputMode="numeric" placeholder="For example 23000" value={form.salary} onChange={(e) => set("salary", e.target.value)} />
        </Field>

        <Field label="Company name" error={err("company")} hint="Saved in capital letters.">
          <Input
            className={INPUT}
            list={suggestions.length ? `${listId}-company` : undefined}
            maxLength={FIELD_LIMITS.company}
            value={form.company}
            onChange={(e) => pickCompany(e.target.value)}
          />
          {suggestions.length > 0 && (
            <datalist id={`${listId}-company`}>
              {[...new Set(suggestions.map((s) => s.company))].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          )}
        </Field>

        <Field label="Footer address" error={err("footerAddress")}>
          <Input
            className={INPUT}
            list={suggestions.length ? `${listId}-address` : undefined}
            maxLength={FIELD_LIMITS.footerAddress}
            value={form.footerAddress}
            onChange={(e) => set("footerAddress", e.target.value)}
          />
          {suggestions.length > 0 && (
            <datalist id={`${listId}-address`}>
              {[...new Set(suggestions.map((s) => s.address))].map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          )}
        </Field>

        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
          {busy ? "Making PDF…" : "Download PDF"}
        </Button>
      </form>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <LetterPreview data={previewData} />
      </div>
    </div>
  );
}
