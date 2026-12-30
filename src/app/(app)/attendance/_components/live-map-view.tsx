"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useRef, useState } from "react";
import { escapeHtml as esc } from "@/lib/attendance/format";
import { wording, type AttGroup } from "@/lib/attendance/groups";
import type { LiveRow, RoutePoint } from "@/lib/attendance/live-types";

const POLL_MS = 20_000;
const COLOR: Record<LiveRow["status"], string> = { ON_SITE: "#059669", AT_PLACE: "#2563eb", AWAY: "#d97706", SIGNAL_LOST: "#dc2626", NO_DATA: "#6b7280" };
const LABEL: Record<LiveRow["status"], string> = { ON_SITE: "On site", AT_PLACE: "At another place", AWAY: "Away from site", SIGNAL_LOST: "Signal lost", NO_DATA: "Waiting for location" };

/** "At Site B" for a saved place, else the plain status. */
const statusText = (r: LiveRow, group: AttGroup) => (r.place && (r.status === "ON_SITE" || r.status === "AT_PLACE") ? `At ${r.place.name}` : wording(group, LABEL[r.status]));

/** The line under the name: a saved place by name, metres only when the place is not known. */
function whereText(r: LiveRow, group: AttGroup): string {
  if (r.place) return r.status === "SIGNAL_LOST" ? `Last seen at ${r.place.name}` : `At ${r.place.name}`;
  return r.distanceM != null ? `${Math.round(r.distanceM)} m from ${wording(group, "site")}` : "Distance unknown";
}

export function LiveMapView({ initialRows, enabled, includeTest, group = "SITE" }: { initialRows: LiveRow[]; enabled: boolean; includeTest: boolean; group?: AttGroup }) {
  const [rows, setRows] = useState(initialRows);
  const [paused, setPaused] = useState(false);
  const [updated, setUpdated] = useState(() => new Date());
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const routeRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);

  const groupQuery = group === "COMPANY" ? "&group=COMPANY" : "";
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/attendance/live?test=${includeTest ? 1 : 0}${groupQuery}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { rows: LiveRow[] };
      setRows(body.rows);
      setUpdated(new Date());
      setError(null);
    } catch {
      setError("Could not refresh. Retrying...");
    }
  }, [includeTest, groupQuery]);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [paused, refresh]);

  // Create the map once.
  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current).setView([22.5, 79], 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    routeRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Redraw pins and site circles whenever the rows change.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const points: L.LatLngExpression[] = [];
    const drawnSites = new Set<string>();
    for (const r of rows) {
      // Circles: the check-in site, plus the saved place the person is at now.
      for (const c of [r.site && { key: r.siteId, name: r.siteName, ...r.site }, r.place]) {
        if (!c || drawnSites.has(c.key)) continue;
        drawnSites.add(c.key);
        L.circle([c.lat, c.lng], { radius: c.radiusM, color: "#2563eb", weight: 1, fillOpacity: 0.07 }).bindTooltip(esc(c.name)).addTo(layer);
        points.push([c.lat, c.lng]);
      }
      if (r.last) {
        L.circleMarker([r.last.lat, r.last.lng], { radius: 9, color: "#fff", weight: 2, fillColor: COLOR[r.status], fillOpacity: 1 })
          .bindTooltip(esc(`${r.name} · ${statusText(r, group)}`))
          .on("click", () => setSelected(r.dayId))
          .addTo(layer);
        points.push([r.last.lat, r.last.lng]);
      }
    }
    if (!fittedRef.current && points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 17 });
      fittedRef.current = true;
    }
  }, [rows, group]);

  // Draw the chosen person's route.
  useEffect(() => {
    const map = mapRef.current;
    const group = routeRef.current;
    if (!map || !group) return;
    group.clearLayers();
    if (!selected) return;
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch(`/api/attendance/live?dayId=${encodeURIComponent(selected)}${groupQuery}`, { cache: "no-store" });
        if (!r.ok || cancelled) return;
        const body = (await r.json()) as { route: RoutePoint[] };
        if (cancelled || body.route.length === 0) return;
        const line = L.polyline(body.route.map((p) => [p.lat, p.lng] as L.LatLngTuple), { color: "#7c3aed", weight: 3, opacity: 0.8 }).addTo(group);
        body.route.forEach((p, i) => {
          if (i % 5 === 0 || i === body.route.length - 1) L.circleMarker([p.lat, p.lng], { radius: 3, color: "#7c3aed", fillOpacity: 1 }).bindTooltip(p.time).addTo(group);
        });
        map.fitBounds(line.getBounds(), { padding: [40, 40], maxZoom: 18 });
      } catch {
        /* the route is a bonus; the pins still work */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected, groupQuery]);

  function focus(r: LiveRow) {
    setSelected((cur) => (cur === r.dayId ? null : r.dayId));
    if (r.last) mapRef.current?.setView([r.last.lat, r.last.lng], 17);
  }

  return (
    <div className="space-y-3">
      {!enabled && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Live tracking is OFF. Turn it on in Attendance &gt; Settings.</div>}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">Updated {updated.toLocaleTimeString()}</span>
        <button type="button" onClick={() => setPaused((p) => !p)} className="h-8 rounded-lg border px-3 text-xs">{paused ? "Resume auto-refresh" : "Pause auto-refresh"}</button>
        <button type="button" onClick={() => void refresh()} className="h-8 rounded-lg border px-3 text-xs">Refresh now</button>
        {error && <span className="text-red-700">{error}</span>}
      </div>
      <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
        <div className="order-2 space-y-2 lg:order-1">
          {rows.length === 0 && <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nobody is being tracked right now.</p>}
          {rows.map((r) => (
            <div key={r.dayId} className={`rounded-xl border bg-card p-3 ${selected === r.dayId ? "ring-2 ring-primary" : ""}`}>
              <button type="button" onClick={() => focus(r)} className="block w-full text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{r.name}</span>
                  <span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ background: COLOR[r.status] }}>{statusText(r, group)}</span>
                </div>
                <div className="text-xs text-muted-foreground">{r.siteName} · in {r.checkInClock}</div>
                <div className="mt-1 text-sm">{whereText(r, group)} · {r.ago}</div>
                {r.phoneNote && (r.status === "NO_DATA" || r.status === "SIGNAL_LOST") && <div className="mt-1 text-xs text-muted-foreground">{r.phoneNote}</div>}
                {r.fakeGps && <div className="mt-1 text-xs font-medium text-red-700">Fake GPS was detected today</div>}
              </button>
              {r.last && (
                <a href={`https://www.google.com/maps?q=${r.last.lat},${r.last.lng}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs text-primary underline">
                  Open in Google Maps
                </a>
              )}
              <div className="text-xs text-muted-foreground">{selected === r.dayId ? "Showing today's route (tap again to hide)" : "Tap to show today's route"}</div>
            </div>
          ))}
        </div>
        <div ref={elRef} className="order-1 h-[60vh] min-h-80 rounded-xl border lg:order-2" />
      </div>
    </div>
  );
}
