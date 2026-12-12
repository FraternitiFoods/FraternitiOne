"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { MultiCombobox } from "@/components/ui/multi-combobox";
import { REPORTING_OPTIONS } from "@/lib/offer-letter/format";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildOfferLetterPdfBase64, downloadOfferLetterPdf } from "@/lib/offer-letter/pdf-download";
import { FIXED_CC, resolveRecipients } from "@/lib/offer-letter/email";
import type { OfferLetterSent } from "@/lib/offer-letter/data";
import { saveOfferLetter, sendOfferLetterEmail } from "../actions";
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

/** Outlet label shown in the dropdown, and the company (legal entity) it puts on the letter. */
const COMPANY_OPTIONS = [
  { label: "TULSI ASHOK VIHAR - MK FOODS", company: "MK FOODS" },
  { label: "TULSI AGRA - VAAS FOODS", company: "VAAS FOODS" },
  { label: "TULSI INDORE - AGANYA FOODS LLP", company: "AGANYA FOODS LLP" },
  { label: "TULSI SPACTURM MALL - AARUNYA HOSPITALITY", company: "AARUNYA HOSPITALITY" },
  { label: "TULSI R-CUBE MALL - MISHRA KITCHEN LEGACY", company: "MISHRA KITCHEN LEGACY" },
  { label: "TULSI BANGALORE - SHIVAM SHYAAM FOODS LLP", company: "SHIVAM SHYAAM FOODS LLP" },
  { label: "TULSI ELAN EPIC - Quenchers Restaurant LLP", company: "QUENCHERS RESTAURANT LLP" },
  { label: "TULSI MOHALI - PUNJAB FLAME", company: "PUNJAB FLAME" },
  { label: "TULSI PRYAGRAJ - Vrinda Associate", company: "VRINDA ASSOCIATE" },
];
const OTHER_COMPANY = "Other";
const COMPANY_ITEMS = [...COMPANY_OPTIONS.map((o) => o.label), OTHER_COMPANY];

/** Which dropdown entry matches a saved company (editing a saved letter); unknown names count as Other. */
function companyChoiceFor(company: string): string | null {
  const c = company.trim().toUpperCase();
  if (!c) return null;
  return COMPANY_OPTIONS.find((o) => o.company === c)?.label ?? OTHER_COMPANY;
}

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
  sent = null,
}: {
  suggestions?: CompanySuggestion[];
  /** Set when editing a saved letter. */
  letterId?: string | null;
  initial?: OfferLetterFormState;
  /** Set when this saved letter was already emailed. */
  sent?: OfferLetterSent | null;
}) {
  const [form, setForm] = useState<OfferLetterFormState>(() => initial ?? emptyForm());
  // Once saved, further clicks update the same letter instead of making a duplicate.
  const [savedId, setSavedId] = useState<string | null>(letterId);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const listId = useId();
  const [mailTo, setMailTo] = useState("");
  const [mailCc, setMailCc] = useState("");
  const [mailError, setMailError] = useState<string | undefined>();
  const [sentInfo, setSentInfo] = useState<OfferLetterSent | null>(sent);
  const [companyChoice, setCompanyChoice] = useState<string | null>(() => companyChoiceFor((initial ?? emptyForm()).company));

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

  async function sendEmail() {
    setShowErrors(true);
    if (Object.keys(errors).length > 0) {
      toast.error("Some details are missing or wrong. Please check the red messages.");
      return;
    }
    const recipients = resolveRecipients(mailTo, mailCc);
    if (!recipients.ok) {
      setMailError(recipients.message);
      return;
    }
    setMailError(undefined);
    if (sentInfo && !window.confirm(`This letter was already emailed to ${sentInfo.to}. Send it again?`)) return;
    setBusy(true);
    try {
      const saved = await saveOfferLetter(savedId, form);
      if (!saved.ok) {
        toast.error(saved.message);
        return;
      }
      setSavedId(saved.id);
      const pdfBase64 = await buildOfferLetterPdfBase64(toLetterData(form));
      const res = await sendOfferLetterEmail({ id: saved.id, to: mailTo, extraCc: mailCc, pdfBase64 });
      if (!res.ok) {
        setMailError(res.message);
        toast.error(res.message);
        return;
      }
      setSentInfo({ at: new Date().toISOString(), to: res.sentTo, by: "" });
      toast.success(`Letter emailed to ${res.sentTo}.`);
    } catch {
      toast.error("The email could not be sent. Nothing was marked as sent. Please try again.");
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

        <Field label="Reporting to" error={err("reportingTo")} hint="You can choose more than one.">
          <MultiCombobox
            name="reportingTo"
            items={[...REPORTING_OPTIONS]}
            defaultValue={form.reportingTo}
            placeholder="Select who the candidate reports to"
            visibleLimit={REPORTING_OPTIONS.length}
            className="min-h-11"
            onValueChange={(v) => set("reportingTo", v)}
          />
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
          <Combobox
            className="h-11"
            items={COMPANY_ITEMS}
            value={companyChoice}
            placeholder="Search or select outlet"
            onValueChange={(v) => {
              setCompanyChoice(v);
              if (v === OTHER_COMPANY) pickCompany("");
              else if (v) pickCompany(COMPANY_OPTIONS.find((o) => o.label === v)?.company ?? "");
            }}
          />
          {companyChoice === OTHER_COMPANY && (
            <Input
              className={cn(INPUT, "mt-2")}
              placeholder="Type the company name"
              aria-label="Company name"
              maxLength={FIELD_LIMITS.company}
              value={form.company}
              onChange={(e) => pickCompany(e.target.value)}
            />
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
          {busy ? "Please wait…" : "Download PDF"}
        </Button>

        <div className="space-y-4 border-t pt-5">
          <h2 className="text-lg font-semibold">Send by email</h2>
          <Field label="Candidate's email (To)" error={mailError}>
            <Input
              type="email"
              className={INPUT}
              placeholder="candidate@example.com"
              maxLength={254}
              value={mailTo}
              onChange={(e) => setMailTo(e.target.value)}
            />
          </Field>
          <Field label="Extra CC (optional)" hint="Separate several addresses with a comma.">
            <Input className={INPUT} placeholder="franchisee@example.com" maxLength={400} value={mailCc} onChange={(e) => setMailCc(e.target.value)} />
          </Field>
          <p className="text-sm text-muted-foreground">Always CC: {FIXED_CC.join(", ")}</p>
          {sentInfo && <p className="text-sm font-medium">Already emailed to {sentInfo.to}.</p>}
          <Button type="button" variant="outline" size="lg" className="h-12 w-full text-base" disabled={busy} onClick={() => void sendEmail()}>
            {busy ? "Please wait…" : sentInfo ? "Send email again" : "Send email"}
          </Button>
        </div>
      </form>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <LetterPreview data={previewData} />
      </div>
    </div>
  );
}
