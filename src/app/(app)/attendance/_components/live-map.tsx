"use client";

import dynamic from "next/dynamic";
import type { LiveRow } from "@/lib/attendance/live-types";

// Leaflet touches `window`, so it is loaded in the browser only.
const LiveMapView = dynamic(() => import("./live-map-view").then((m) => m.LiveMapView), {
  ssr: false,
  loading: () => <div className="h-[60vh] rounded-xl border bg-muted/40" />,
});

export function LiveMap({ initialRows, enabled }: { initialRows: LiveRow[]; enabled: boolean }) {
  return <LiveMapView initialRows={initialRows} enabled={enabled} />;
}
