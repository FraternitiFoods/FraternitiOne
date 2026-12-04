"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ExternalLink, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import {
  STAGE_LINK_TITLE_MAX,
  STAGE_LINK_URL_MAX,
  STAGE_LINKS_PER_STAGE_MAX,
  stageLinkSchema,
} from "@/lib/dashboard-site-input";
import type { StageLink } from "@/lib/dashboard-data";
import {
  addDashboardStageLink,
  deleteDashboardStageLink,
  updateDashboardStageLink,
  type ActionState,
} from "../actions";

type Mode = { kind: "idle" } | { kind: "add" } | { kind: "edit"; id: string } | { kind: "delete"; id: string };

/** "drive.google.com" for display only; the real URL is always what the anchor opens. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Three-dot button + popover box with the links of ONE stage of ONE site.
 * Everyone who can see the site may open it; `canManage` (Admin) adds the
 * add / edit / delete controls. The server actions re-check the role, so
 * `canManage` only decides what is drawn. The list comes from props and is
 * refreshed by the actions' revalidatePath.
 */
export function StageLinksButton({
  siteId,
  stageNo,
  stageName,
  links,
  canManage,
  className,
}: {
  siteId: string;
  stageNo: number;
  stageName: string;
  links: StageLink[];
  canManage: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const atLimit = links.length >= STAGE_LINKS_PER_STAGE_MAX;

  function reset() {
    setMode({ kind: "idle" });
    setTitle("");
    setUrl("");
    setError(null);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  /** Runs a server action; on success back to the plain list, on failure keep the form and show why. */
  function run(action: () => Promise<ActionState>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result?.error) setError(result.error);
      else reset();
    });
  }

  function startAdd() {
    setError(null);
    setTitle("");
    setUrl("");
    setMode({ kind: "add" });
  }

  function startEdit(link: StageLink) {
    setError(null);
    setTitle(link.title);
    setUrl(link.url);
    setMode({ kind: "edit", id: link.id });
  }

  function submitForm(e: FormEvent) {
    e.preventDefault();
    const parsed = stageLinkSchema.safeParse({ title, url });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input.");
      return;
    }
    if (mode.kind === "add") run(() => addDashboardStageLink(siteId, stageNo, parsed.data.title, parsed.data.url));
    else if (mode.kind === "edit") {
      const id = mode.id;
      run(() => updateDashboardStageLink(id, parsed.data.title, parsed.data.url));
    }
  }

  const form = (
    <form onSubmit={submitForm} className="space-y-2 rounded-md border bg-muted/30 p-2">
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title, e.g. Agreement folder"
        maxLength={STAGE_LINK_TITLE_MAX}
        aria-label="Link title"
        autoFocus
        autoComplete="off"
      />
      <Input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://drive.google.com/…"
        maxLength={STAGE_LINK_URL_MAX}
        inputMode="url"
        aria-label="Link URL"
        autoComplete="off"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={reset} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : mode.kind === "edit" ? "Save" : "Add"}
        </Button>
      </div>
    </form>
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label={`Links for Stage ${stageNo}${links.length > 0 ? ` (${links.length})` : ""}`}
        className={cn(
          "relative inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted aria-expanded:text-foreground",
          className
        )}
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
        {links.length > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-semibold text-primary-foreground"
            aria-hidden="true"
          >
            {links.length}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent>
        <PopoverTitle>Stage {stageNo} links</PopoverTitle>
        <p className="mb-2 truncate text-xs text-muted-foreground">{stageName}</p>

        {links.length === 0 && mode.kind !== "add" && (
          <p className="py-3 text-center text-xs text-muted-foreground">No links added yet.</p>
        )}

        <ul className="space-y-1">
          {links.map((link) => {
            if (mode.kind === "edit" && mode.id === link.id) return <li key={link.id}>{form}</li>;
            const confirming = mode.kind === "delete" && mode.id === link.id;
            const host = hostOf(link.url);
            return (
              <li key={link.id} className="flex items-center gap-1 rounded-md px-1 py-1 hover:bg-muted/60">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{link.title}</span>
                    {host && <span className="block truncate text-[11px] text-muted-foreground">{host}</span>}
                  </span>
                </a>

                {canManage &&
                  (confirming ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs">
                      <span className="text-destructive">Delete?</span>
                      <Button
                        type="button"
                        size="xs"
                        variant="destructive"
                        disabled={pending}
                        onClick={() => run(() => deleteDashboardStageLink(link.id))}
                      >
                        Yes
                      </Button>
                      <Button type="button" size="xs" variant="outline" disabled={pending} onClick={reset}>
                        No
                      </Button>
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Edit ${link.title}`}
                        disabled={pending}
                        onClick={() => startEdit(link)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${link.title}`}
                        disabled={pending}
                        onClick={() => {
                          setError(null);
                          setMode({ kind: "delete", id: link.id });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  ))}
              </li>
            );
          })}
        </ul>

        {canManage && (
          <div className="mt-2">
            {mode.kind === "add" ? (
              form
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full"
                disabled={pending || atLimit}
                onClick={startAdd}
              >
                <Plus />
                {atLimit ? `Limit of ${STAGE_LINKS_PER_STAGE_MAX} links reached` : "Add link"}
              </Button>
            )}
          </div>
        )}

        {error && (
          <p className="mt-2 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
