"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Item photo thumbnail; click opens the full-size photo. URLs are computed on the server (Cloudinary). */
export function PhotoThumb({ thumbUrl, fullUrl, name }: { thumbUrl: string; fullUrl: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`View photo of ${name}`} className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl} alt={name} width={40} height={40} loading="lazy" className="size-10 rounded-md object-cover ring-1 ring-foreground/10" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fullUrl} alt={name} className="max-h-[70vh] w-full rounded-lg object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}
