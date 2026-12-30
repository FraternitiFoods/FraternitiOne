"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MapPin, MapPinOff, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteAttPlace, saveAttPlace, saveSiteGeo, saveSiteGeoManual, saveSiteRadius, type ActionResult } from "../actions";
import { LocationForm, type LocationValues } from "./location-form";

export type PlaceItem = { id: string; name: string; geo: { lat: number; lng: number; radiusM: number; setByName: string; setAt: string } | null };
/** `office`: a place company employees check in at. */
type Kind = "site" | "place" | "office";
const NOUN: Record<Kind, string> = { site: "site", place: "location", office: "office" };

function saveItem(kind: Kind, id: string | null, v: LocationValues): Promise<ActionResult> {
  if (kind !== "site") return saveAttPlace({ id, ...v }, kind === "office");
  const siteId = id ?? "";
  if (!v.point) return saveSiteRadius(siteId, v.radiusM);
  const { lat, lng, accuracyM } = v.point;
  return accuracyM === null ? saveSiteGeoManual({ siteId, lat, lng, radiusM: v.radiusM }) : saveSiteGeo({ siteId, lat, lng, accuracyM, radiusM: v.radiusM });
}

function PlaceCard({ item, kind, defaultRadiusM }: { item: PlaceItem; kind: Kind; defaultRadiusM: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { name, geo } = item;

  function remove() {
    startTransition(async () => {
      const r = await deleteAttPlace(item.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${name}: deleted.`);
      router.refresh();
    });
  }

  return (
    <li className={`space-y-3 rounded-xl border border-l-4 bg-card p-4 shadow-sm transition-shadow hover:shadow-md ${geo ? "border-l-emerald-500" : "border-l-red-500"} ${editing ? "sm:col-span-2" : ""}`}>
      <div className="flex items-start gap-3">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${geo ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
          {geo ? <MapPin className="size-5" /> : <MapPinOff className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold break-words">{name}</div>
          <div className={`text-sm font-medium ${geo ? "text-emerald-700" : "text-red-700"}`}>{geo ? `GPS set · ${geo.radiusM} m` : "GPS not set"}</div>
          {geo && (
            <div className="text-xs text-muted-foreground">
              Set by {geo.setByName}, {new Date(geo.setAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}
            </div>
          )}
        </div>
      </div>
      {editing ? (
        <LocationForm
          name={kind !== "site" ? name : null}
          hasPoint={!!geo}
          radiusM={geo?.radiusM ?? defaultRadiusM}
          onSave={async (v) => {
            const r = await saveItem(kind, item.id, v);
            if (r.ok) {
              toast.success(`${v.name.trim() || name}: saved.`);
              router.refresh();
            }
            return r;
          }}
          onDone={() => setEditing(false)}
        />
      ) : confirming ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Delete {name}?</span>
          <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={remove}>{pending ? "Deleting..." : "Yes, delete"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant={geo ? "outline" : "default"} onClick={() => setEditing(true)}>
            {geo ? <><Pencil /> Edit</> : <><MapPin /> Set location</>}
          </Button>
          {geo && (
            <a href={`https://www.google.com/maps?q=${geo.lat},${geo.lng}`} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline-offset-4 hover:underline">
              Open in Maps
            </a>
          )}
          {kind !== "site" && (
            <Button type="button" size="icon-sm" variant="destructive" aria-label={`Delete ${name}`} onClick={() => setConfirming(true)} className="ml-auto">
              <Trash2 />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** The card grid of the Sites, Other Locations and Offices tabs. Missing GPS points come first. */
export function PlaceGrid({ items, kind, defaultRadiusM }: { items: PlaceItem[]; kind: Kind; defaultRadiusM: number }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const q = query.trim().toLowerCase();
  const shown = items.filter((i) => i.name.toLowerCase().includes(q)).sort((a, b) => Number(!!a.geo) - Number(!!b.geo));
  const set = items.filter((i) => i.geo).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-800">{set} set</span>
        {items.length - set > 0 && <span className="rounded-full bg-red-100 px-3 py-1 text-sm font-medium text-red-800">{items.length - set} missing</span>}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search by name" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="pl-8" />
        </div>
        {kind !== "site" && !adding && (
          <Button type="button" onClick={() => setAdding(true)}><Plus /> Add {NOUN[kind]}</Button>
        )}
      </div>
      {adding && (
        <div className="rounded-xl border border-l-4 border-l-blue-500 bg-card p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">New {NOUN[kind]}</h2>
          <LocationForm
            name=""
            hasPoint={false}
            radiusM={defaultRadiusM}
            onSave={async (v) => {
              const r = await saveItem(kind, null, v);
              if (r.ok) {
                toast.success(`${v.name.trim()}: added.`);
                router.refresh();
              }
              return r;
            }}
            onDone={() => setAdding(false)}
          />
        </div>
      )}
      {shown.length === 0 ? (
        !adding && (
          <div className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
            <MapPin className="mx-auto mb-2 size-8 text-blue-500" />
            {q ? "Nothing matches this search." : kind === "place" ? "No other locations yet. Add your office or warehouse, and the Live Map will show it by name." : kind === "office" ? "No offices yet. Add your office with its GPS point, then switch employees ON." : "No active sites."}
          </div>
        )
      ) : (
        <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((i) => <PlaceCard key={i.id} item={i} kind={kind} defaultRadiusM={defaultRadiusM} />)}
        </ul>
      )}
    </div>
  );
}
