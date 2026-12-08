"use client";

import { cloneElement, useActionState, useRef, useState, type ReactElement } from "react";
import { FileTextIcon, Loader2Icon, PaperclipIcon, XIcon } from "lucide-react";
import { saveContract, type ContractActionState } from "../actions";
import { uploadExpenseFile } from "../../_components/upload-expense-file";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export type EditableContract = {
  id: string;
  code: string;
  date: string;
  siteName: string;
  contractorName: string;
  scope: string;
  agreedPrice: number;
  hasLetter: boolean;
  letterName: string | null;
};

type Uploaded = { storageKey: string; fileName: string; mimeType: string; size: number };

/** Add (omit `contract`) or edit a contract. Outer/inner split so every open starts with fresh state. */
export function ContractDialog({
  contract,
  sites,
  today,
  trigger,
}: {
  contract?: EditableContract;
  sites: { id: string; name: string }[];
  today: string;
  trigger: ReactElement<{ onClick?: () => void }>;
}) {
  const [open, setOpen] = useState(false);
  const [instanceKey, setInstanceKey] = useState(0);
  return (
    <>
      {cloneElement(trigger, {
        onClick: () => {
          setInstanceKey((k) => k + 1);
          setOpen(true);
        },
      })}
      <ContractDialogContent key={instanceKey} open={open} onOpenChange={setOpen} contract={contract} sites={sites} today={today} />
    </>
  );
}

function ContractDialogContent({
  open,
  onOpenChange,
  contract,
  sites,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contract?: EditableContract;
  sites: { id: string; name: string }[];
  today: string;
}) {
  const isEdit = !!contract;
  const [state, action, pending] = useActionState<ContractActionState, FormData>(saveContract.bind(null, contract?.id ?? null), undefined);
  const dialogOpen = open && !state?.success;

  const fileRef = useRef<HTMLInputElement>(null);
  const [letter, setLetter] = useState<Uploaded | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [removeLetter, setRemoveLetter] = useState(false);
  const uploading = progress !== null;

  async function pick(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    setUploadError(null);
    setProgress(0);
    try {
      const u = await uploadExpenseFile({ kind: "LETTER", file, onProgress: setProgress });
      setLetter({ storageKey: u.storageKey, fileName: u.fileName, mimeType: u.mimeType, size: u.size });
      setRemoveLetter(false);
    } catch (err) {
      setLetter(null);
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${contract.code}` : "Add contract"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? `The site (${contract.siteName}) can't be changed: entries tagged to this contract stay on it.`
              : "The contract number (C-001, C-002 …) is given automatically."}
          </DialogDescription>
        </DialogHeader>

        <form action={action} className="space-y-4">
          {letter && (
            <>
              <input type="hidden" name="letterKey" value={letter.storageKey} />
              <input type="hidden" name="letterName" value={letter.fileName} />
              <input type="hidden" name="letterMime" value={letter.mimeType} />
              <input type="hidden" name="letterSize" value={String(letter.size)} />
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="c-date">Date</Label>
              <Input id="c-date" name="date" type="date" defaultValue={contract?.date ?? today} max={today} min="2020-01-01" />
            </div>
            {!isEdit && (
              <div className="space-y-1.5">
                <Label htmlFor="c-site">Site</Label>
                <select id="c-site" name="siteId" required defaultValue="" className={SELECT_CLASS}>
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
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-name">Contractor</Label>
            <Input id="c-name" name="contractorName" required maxLength={120} defaultValue={contract?.contractorName ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-scope">Scope of work</Label>
            <Textarea id="c-scope" name="scope" required maxLength={1000} defaultValue={contract?.scope ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-price">Agreed price, final (₹)</Label>
            <Input id="c-price" name="agreedPrice" required inputMode="decimal" autoComplete="off" defaultValue={contract ? String(contract.agreedPrice) : ""} />
          </div>

          <div className="space-y-2">
            <Label>Signed letter (PDF or photo)</Label>
            {isEdit && contract.hasLetter && !letter && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <a href={`/api/site-expense/contracts/${contract.id}/letter`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
                  <FileTextIcon className="size-4" /> {contract.letterName ?? "Signed letter"}
                </a>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" name="removeLetter" checked={removeLetter} onChange={(e) => setRemoveLetter(e.target.checked)} />
                  Remove it
                </label>
              </div>
            )}
            {letter && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-foreground/5 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-1.5">
                  <PaperclipIcon className="size-4 shrink-0" />
                  <span className="truncate">{letter.fileName}</span>
                </span>
                <button type="button" aria-label="Remove the new letter" onClick={() => setLetter(null)} className="shrink-0 text-muted-foreground hover:text-foreground">
                  <XIcon className="size-4" />
                </button>
              </div>
            )}
            <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <Loader2Icon className="animate-spin" /> : <PaperclipIcon />}
              {uploading ? `Uploading ${progress}%` : letter || (isEdit && contract.hasLetter) ? "Replace letter" : "Add letter"}
            </Button>
            <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} />
            {uploadError && <p className="text-sm text-destructive" role="alert">{uploadError}</p>}
          </div>

          {state?.error && (
            <p className="text-sm text-destructive" role="alert">
              {state.error}
            </p>
          )}

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending || uploading}>
              {pending ? "Saving…" : isEdit ? "Save" : "Add contract"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
