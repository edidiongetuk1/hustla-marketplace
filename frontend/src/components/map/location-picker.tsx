"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export interface PickedPoint {
  lat: number;
  lng: number;
}

function pinIcon(): L.DivIcon {
  return L.divIcon({
    className: "nb-pin",
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;padding:4px 8px;border:2px solid #0c0b09;border-radius:10px;background:#ff7a3d;color:#0c0b09;font-weight:800;font-size:11px;line-height:1;box-shadow:2px 2px 0 0 #0c0b09;">JOB HERE</div>`,
    iconSize: [84, 26],
    iconAnchor: [42, 28],
  });
}

function ClickHandler({ onPick }: { onPick: (point: PickedPoint) => void }) {
  useMapEvents({
    click(event) {
      onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function Controller({ center, value }: { center: PickedPoint; value: PickedPoint | null }) {
  const map = useMap();
  useEffect(() => {
    if (value) {
      map.setView([value.lat, value.lng], Math.max(map.getZoom(), 15));
    } else {
      map.setView([center.lat, center.lng], 14);
    }
  }, [center, value, map]);
  return null;
}

export default function LocationPicker({
  center,
  value,
  onChange,
}: {
  center: PickedPoint;
  value: PickedPoint | null;
  onChange: (point: PickedPoint) => void;
}) {
  const icon = useMemo(() => pinIcon(), []);
  const markerPos = value ?? center;

  return (
    <div className="h-[240px] w-full overflow-hidden rounded-2xl border-2 border-ink shadow-nb-sm sm:h-[260px]">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={14}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        <ClickHandler onPick={onChange} />
        <Controller center={center} value={value} />
        <Marker
          position={[markerPos.lat, markerPos.lng]}
          icon={icon}
          draggable
          eventHandlers={{
            dragend: (event) => {
              const point = (event.target as L.Marker).getLatLng();
              onChange({ lat: point.lat, lng: point.lng });
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
