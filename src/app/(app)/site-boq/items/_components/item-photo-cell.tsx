"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ImagePrepareError, prepareItemPhoto } from "@/lib/image-resize";
import { removeItemPhoto, setItemPhoto } from "../actions";

/**
 * Photo cell of the Items table. Photo present: 40px square thumbnail (centred
 * crop, URL computed on the server) that opens a preview of the WHOLE image.
 * No photo + `editable` (Admin, WEBSITE_LIVE — decided on the server page and
 * re-checked by the actions): a "+" tile that picks a picture. `editable` also
 * adds Replace / Remove to the preview. The browser shrinks every picture to a
 * small JPEG first, so any size/shape the Admin picks works.
 */
export function ItemPhotoCell({
  itemId,
  name,
  thumbUrl,
  fullUrl,
  editable,
}: {
  itemId: string;
  name: string;
  thumbUrl: string | null;
  fullUrl: string | null;
  editable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be picked again after an error
    if (!file) return;
    startTransition(async () => {
      try {
        const blob = await prepareItemPhoto(file);
        const fd = new FormData();
        fd.set("photo", blob, "photo.jpg");
        const result = await setItemPhoto(itemId, fd);
        if (result?.error) {
          toast.error(result.error);
          return;
        }
        toast.success("Photo saved");
        setOpen(false);
      } catch (err) {
        toast.error(err instanceof ImagePrepareError ? err.message : "Couldn't upload the photo. Please try again.");
      }
    });
  }

  function handleRemove() {
    startTransition(async () => {
      try {
        const result = await removeItemPhoto(itemId);
        if (result?.error) {
          toast.error(result.error);
          return;
        }
        toast.success("Photo removed");
        setConfirmRemove(false);
        setOpen(false);
      } catch {
        toast.error("Couldn't remove the photo. Please try again.");
      }
    });
  }

  const picker = editable ? (
    <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} tabIndex={-1} />
  ) : null;

  if (!thumbUrl || !fullUrl) {
    if (!editable) return null;
    return (
      <>
        {picker}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={pending}
          aria-label={`Add photo for ${name}`}
          title="Add photo"
          className="flex size-10 items-center justify-center rounded-md border border-dashed border-muted-foreground/40 text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="size-4" aria-hidden="true" />}
        </button>
      </>
    );
  }

  return (
    <>
      {picker}
      <button type="button" onClick={() => setOpen(true)} aria-label={`View photo of ${name}`} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl} alt={name} width={40} height={40} loading="lazy" className="size-10 rounded-md object-cover ring-1 ring-foreground/10" />
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setConfirmRemove(false);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fullUrl} alt={name} className="max-h-[70vh] w-full rounded-lg object-contain" />
          {editable && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {confirmRemove ? (
                <>
                  <span className="text-sm text-destructive">Remove this photo?</span>
                  <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={handleRemove}>
                    {pending ? "Removing…" : "Yes, remove"}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirmRemove(false)}>
                    No
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => inputRef.current?.click()}>
                    {pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                    {pending ? "Uploading…" : "Replace photo"}
                  </Button>
                  <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => setConfirmRemove(true)}>
                    Remove photo
                  </Button>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
