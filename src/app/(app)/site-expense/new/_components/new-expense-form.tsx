"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CameraIcon, CheckCircle2Icon, ImageIcon, Loader2Icon, XIcon } from "lucide-react";
import { cn } from "cn";
import { submitExpense, type ExpenseActionState } from "../../actions";
import { uploadExpenseFile } from "../../_components/upload-expense-file";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_BILL_FILES } from "@/lib/site-expense-files-rules";

type Option = { value: string; label: string };
type Category = { id: string; name: string; formGroup: string };

const KINDS = [
  { value: "MISTRI", label: "Mistri", hint: "Labour and work" },
  { value: "MATERIAL", label: "Material", hint: "Things bought" },
  { value: "TRAVEL", label: "Travel", hint: "Travel, food, stay" },
  { value: "OTHERS", label: "Others", hint: "Type your own" },
] as const;

const FIELD = "h-11 text-base";
const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

type PickedFile = {
  localId: string;
  name: string;
  previewUrl: string;
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
  uploaded?: { storageKey: string; fileName: string; mimeType: string; size: number };
};

/** A row of big tap buttons acting as a radio group (works with a thumb, no dropdown needed). */
function Choice({
  name,
  value,
  onChange,
  options,
  columns = 2,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; hint?: string }[];
  columns?: 2 | 3;
}) {
  return (
    <div role="radiogroup" className={cn("grid gap-2", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
      <input type="hidden" name={name} value={value} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-12 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
            value === o.value
              ? "border-foreground bg-foreground/10 font-medium"
              : "border-input hover:bg-foreground/5"
          )}
        >
          <span className="block text-base leading-tight">{o.label}</span>
          {o.hint && <span className="block text-xs text-muted-foreground">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function NewExpenseForm({
  sites,
  categories,
  payers,
  modes,
  defaultName,
  today,
}: {
  sites: { id: string; name: string }[];
  categories: Category[];
  payers: Option[];
  modes: Option[];
  defaultName: string;
  today: string;
}) {
  // Site and name survive "Add another": repeat entries from one place are the common case.
  const [siteId, setSiteId] = useState(sites.length === 1 ? sites[0].id : "");
  const [filledBy, setFilledBy] = useState(defaultName);
  const [round, setRound] = useState(0);

  return (
    <ExpenseFormRound
      key={round}
      siteId={siteId}
      setSiteId={setSiteId}
      filledBy={filledBy}
      setFilledBy={setFilledBy}
      sites={sites}
      categories={categories}
      payers={payers}
      modes={modes}
      today={today}
      onAddAnother={() => setRound((r) => r + 1)}
    />
  );
}

function ExpenseFormRound({
  siteId,
  setSiteId,
  filledBy,
  setFilledBy,
  sites,
  categories,
  payers,
  modes,
  today,
  onAddAnother,
}: {
  siteId: string;
  setSiteId: (v: string) => void;
  filledBy: string;
  setFilledBy: (v: string) => void;
  sites: { id: string; name: string }[];
  categories: Category[];
  payers: Option[];
  modes: Option[];
  today: string;
  onAddAnother: () => void;
}) {
  const [state, action, pending] = useActionState<ExpenseActionState, FormData>(submitExpense, undefined);
  const [formGroup, setFormGroup] = useState<string>("");
  const [categoryId, setCategoryId] = useState("");
  const [payer, setPayer] = useState("");
  const [mode, setMode] = useState(modes.length === 1 ? modes[0].value : "");
  const [taxInvoice, setTaxInvoice] = useState("");
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const previewsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls = previewsRef.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const items = categories.filter((c) => c.formGroup === formGroup);
  const uploading = files.some((f) => f.status === "uploading");
  const uploaded = files.filter((f) => f.status === "done" && f.uploaded);

  function chooseKind(value: string) {
    setFormGroup(value);
    const next = categories.filter((c) => c.formGroup === value);
    setCategoryId(next.length === 1 ? next[0].id : "");
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list);
    const room = MAX_BILL_FILES - files.length;
    if (picked.length > room) setLocalError(`You can add at most ${MAX_BILL_FILES} photos.`);
    else setLocalError(null);

    for (const file of picked.slice(0, Math.max(0, room))) {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const previewUrl = URL.createObjectURL(file);
      previewsRef.current.push(previewUrl);
      setFiles((prev) => [...prev, { localId, name: file.name, previewUrl, progress: 0, status: "uploading" }]);
      const patch = (fields: Partial<PickedFile>) =>
        setFiles((prev) => prev.map((f) => (f.localId === localId ? { ...f, ...fields } : f)));
      uploadExpenseFile({ kind: "BILL", file, onProgress: (progress) => patch({ progress }) })
        .then((u) =>
          patch({
            status: "done",
            progress: 100,
            uploaded: { storageKey: u.storageKey, fileName: u.fileName, mimeType: u.mimeType, size: u.size },
          })
        )
        .catch((err: unknown) =>
          patch({ status: "error", error: err instanceof Error ? err.message : "Upload failed." })
        );
    }
  }

  function removeFile(localId: string) {
    setFiles((prev) => prev.filter((f) => f.localId !== localId));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (uploading) {
      e.preventDefault();
      setLocalError("Wait for the photos to finish uploading.");
      return;
    }
    if (uploaded.length === 0) {
      e.preventDefault();
      setLocalError("Add at least one bill photo.");
      return;
    }
    setLocalError(null);
  }

  if (state?.success) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <CheckCircle2Icon className="mx-auto size-12 text-emerald-600" aria-hidden />
        <h2 className="text-lg font-semibold">Expense saved</h2>
        <p className="text-sm text-muted-foreground">It is now waiting for approval.</p>
        <div className="flex flex-col gap-2">
          <Button size="lg" className="h-12 text-base" onClick={onAddAnother}>
            Add another
          </Button>
          <Button nativeButton={false} size="lg" variant="outline" className="h-12 text-base" render={<Link href="/site-expense/entry-desk" />}>
            Go to Entry Desk
          </Button>
        </div>
      </div>
    );
  }

  const error = localError ?? state?.error ?? null;

  return (
    <form action={action} onSubmit={onSubmit} className="mx-auto max-w-lg space-y-5">
      <input type="hidden" name="files" value={JSON.stringify(uploaded.map((f) => ({ ...f.uploaded, size: f.uploaded!.size })))} />

      <div className="space-y-1.5">
        <Label htmlFor="siteId">Site</Label>
        <select id="siteId" name="siteId" required value={siteId} onChange={(e) => setSiteId(e.target.value)} className={SELECT_CLASS}>
          <option value="" disabled>
            Choose a site…
          </option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="expenseDate">Expense date</Label>
          <Input id="expenseDate" name="expenseDate" type="date" defaultValue={today} max={today} min="2020-01-01" className={FIELD} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filledBy">Your name</Label>
          <Input id="filledBy" name="filledBy" required maxLength={80} value={filledBy} onChange={(e) => setFilledBy(e.target.value)} className={FIELD} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>What kind of spend?</Label>
        <Choice name="formGroup" value={formGroup} onChange={chooseKind} options={[...KINDS]} />
      </div>

      {formGroup && formGroup !== "OTHERS" && (
        <div className="space-y-1.5">
          <Label htmlFor="categoryId">{formGroup === "MISTRI" ? "Which work?" : formGroup === "MATERIAL" ? "Which material?" : "Which item?"}</Label>
          <select id="categoryId" name="categoryId" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={SELECT_CLASS}>
            <option value="" disabled>
              Choose…
            </option>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {items.length === 0 && <p className="text-xs text-destructive">No items are set up for this kind yet. Ask an Admin.</p>}
        </div>
      )}

      {formGroup === "TRAVEL" && (
        <div className="space-y-1.5">
          <Label htmlFor="travelRoute">From where to where (optional)</Label>
          <Input id="travelRoute" name="travelRoute" maxLength={120} placeholder="e.g. Indore to Ujjain" className={FIELD} />
        </div>
      )}

      {formGroup === "OTHERS" && (
        <div className="space-y-1.5">
          <Label htmlFor="customCategoryName">Category name</Label>
          <Input id="customCategoryName" name="customCategoryName" required maxLength={80} placeholder="What was it for?" className={FIELD} />
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Who paid?</Label>
        <Choice name="payer" value={payer} onChange={setPayer} options={payers} />
      </div>

      <div className="space-y-1.5">
        <Label>Mode of payment</Label>
        <Choice name="modeOfPayment" value={mode} onChange={setMode} options={modes} columns={modes.length === 3 ? 3 : 2} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="amountPaid">Amount paid (₹)</Label>
        <Input id="amountPaid" name="amountPaid" required inputMode="decimal" autoComplete="off" placeholder="0" className={cn(FIELD, "text-lg")} />
      </div>

      <div className="space-y-1.5">
        <Label>Tax invoice?</Label>
        <Choice
          name="taxInvoice"
          value={taxInvoice}
          onChange={setTaxInvoice}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="vendorBillDetails">Vendor / bill details (optional)</Label>
        <Input id="vendorBillDetails" name="vendorBillDetails" maxLength={300} className={FIELD} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="details">Details (optional)</Label>
        <Textarea id="details" name="details" maxLength={1000} placeholder="What exactly was bought or done?" />
      </div>

      <div className="space-y-2">
        <Label>Bill photo(s) — required</Label>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="h-12 text-base" onClick={() => cameraRef.current?.click()}>
            <CameraIcon /> Take photo
          </Button>
          <Button type="button" variant="outline" className="h-12 text-base" onClick={() => galleryRef.current?.click()}>
            <ImageIcon /> From gallery
          </Button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />

        {files.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {files.map((f) => (
              <li key={f.localId} className="relative aspect-square overflow-hidden rounded-lg ring-1 ring-foreground/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.previewUrl} alt={f.name} className="size-full object-cover" />
                {f.status === "uploading" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/50 text-xs text-white">
                    <Loader2Icon className="size-5 animate-spin" />
                    {f.progress}%
                  </div>
                )}
                {f.status === "error" && (
                  <div className="absolute inset-0 flex items-center justify-center bg-destructive/80 p-1 text-center text-[11px] text-white">
                    {f.error}
                  </div>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => removeFile(f.localId)}
                  className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  <XIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={pending || uploading}>
        {pending ? "Saving…" : uploading ? "Uploading photos…" : "Submit expense"}
      </Button>
    </form>
  );
}
