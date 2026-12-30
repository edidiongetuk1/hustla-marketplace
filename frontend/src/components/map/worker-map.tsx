"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { formatNaira } from "@/lib/format";
import type { WorkerSummary } from "@/lib/types";

function pinIcon(label: string, active: boolean): L.DivIcon {
  const bg = active ? "#0c0b09" : "#c8f560";
  const fg = active ? "#fff8e7" : "#0c0b09";
  return L.divIcon({
    className: "nb-pin",
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;padding:4px 8px;border:2px solid #0c0b09;border-radius:10px;background:${bg};color:${fg};font-weight:800;font-size:11px;line-height:1;box-shadow:2px 2px 0 0 #0c0b09;">${label}</div>`,
    iconSize: [72, 26],
    iconAnchor: [36, 28],
    popupAnchor: [0, -26],
  });
}

function centerIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: "nb-pin",
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;padding:4px 9px;border:2px solid #0c0b09;border-radius:999px;background:#4b6bfb;color:#fff;font-weight:800;font-size:10px;line-height:1;box-shadow:2px 2px 0 0 #0c0b09;">YOU · ${label}</div>`,
    iconSize: [110, 26],
    iconAnchor: [55, 13],
  });
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    const apply = () => {
      if (points.length === 1) {
        map.setView(points[0], 13);
        return;
      }
      const bounds = L.latLngBounds(points);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
    };
    // The map may be mounted inside a hidden (display:none) column on mobile list view;
    // wait until it actually has a size, then fit once it becomes visible.
    let hidden = map.getSize().x === 0;
    if (!hidden) apply();
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      const size = map.getSize();
      const visible = size.x > 0 && size.y > 0;
      if (visible && hidden) apply();
      hidden = !visible;
    });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [points, map]);
  return null;
}

export default function WorkerMap({
  center,
  workers,
  selectedId,
  onSelect,
}: {
  center: { lat: number; lng: number; label: string };
  workers: WorkerSummary[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  const points = useMemo<[number, number][]>(
    () => [[center.lat, center.lng], ...workers.map((w) => [w.lat, w.lng] as [number, number])],
    [center, workers]
  );

  return (
    <div className="h-[460px] w-full overflow-hidden rounded-2xl border-2 border-ink shadow-nb xl:h-[min(72vh,680px)]">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={12}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        <Marker position={[center.lat, center.lng]} icon={centerIcon(center.label)} interactive={false} />
        {workers.map((worker) => (
          <Marker
            key={worker.id}
            position={[worker.lat, worker.lng]}
            icon={pinIcon(formatNaira(worker.rateFrom).replace(",", ","), selectedId === worker.id)}
            eventHandlers={{ click: () => onSelect?.(worker.id) }}
          >
            <Popup>
              <div style={{ minWidth: 170 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>{worker.name}</div>
                <div style={{ fontSize: 12, marginTop: 2 }}>
                  {worker.tradeName} · {worker.area}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>
                  {worker.rating != null ? `★ ${worker.rating.toFixed(1)} (${worker.ratingsCount})` : "New"}
                  {worker.distanceKm != null ? ` · ${worker.distanceKm.toFixed(1)} km` : ""}
                </div>
                <div style={{ fontSize: 12, marginTop: 2 }}>
                  From {formatNaira(worker.rateFrom)} · {worker.available ? "Available" : "Not available"}
                </div>
                <Link
                  href={`/workers/${worker.id}`}
                  style={{
                    display: "inline-block",
                    marginTop: 8,
                    padding: "5px 10px",
                    border: "2px solid #0c0b09",
                    borderRadius: 8,
                    background: "#c8f560",
                    color: "#0c0b09",
                    fontWeight: 800,
                    fontSize: 12,
                    textDecoration: "none",
                  }}
                >
                  View profile →
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
        <FitBounds points={points} />
      </MapContainer>
    </div>
  );
}
