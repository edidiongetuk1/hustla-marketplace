"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, MapPin, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { haversineKm } from "@/lib/areas";

export interface JobMapDestination {
  lat: number;
  lng: number;
  label: string;
}

interface Point {
  lat: number;
  lng: number;
}

interface RouteInfo {
  points: [number, number][];
  distanceKm: number;
  durationMin: number;
}

function pinIcon(label: string, bg: string, fg: string): L.DivIcon {
  return L.divIcon({
    className: "nb-pin",
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;padding:4px 8px;border:2px solid #0c0b09;border-radius:10px;background:${bg};color:${fg};font-weight:800;font-size:11px;line-height:1;box-shadow:2px 2px 0 0 #0c0b09;">${label}</div>`,
    iconSize: [72, 26],
    iconAnchor: [36, 28],
  });
}

function FitPoints({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
  }, [points, map]);
  return null;
}

async function fetchRoute(origin: Point, dest: Point): Promise<RouteInfo> {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.lng.toFixed(6)},${origin.lat.toFixed(6)};${dest.lng.toFixed(6)},${dest.lat.toFixed(6)}` +
    `?overview=full&geometries=geojson&alternatives=false&steps=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Routing failed (${res.status})`);
  const data = (await res.json()) as {
    code?: string;
    routes?: Array<{ distance?: number; duration?: number; geometry?: { coordinates?: [number, number][] } }>;
  };
  const route = data.routes?.[0];
  const coords = route?.geometry?.coordinates;
  if (
    data.code !== "Ok" ||
    !route ||
    !coords ||
    coords.length < 2 ||
    typeof route.distance !== "number" ||
    typeof route.duration !== "number"
  ) {
    throw new Error("No route found");
  }
  return {
    points: coords.map(([lng, lat]) => [lat, lng] as [number, number]),
    distanceKm: route.distance / 1000,
    durationMin: Math.max(1, Math.round(route.duration / 60)),
  };
}

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export default function JobMap({
  destination,
  address,
  exact,
}: {
  destination: JobMapDestination;
  address: string | null;
  exact: boolean;
}) {
  const destLat = destination.lat;
  const destLng = destination.lng;
  const [origin, setOrigin] = useState<Point | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [status, setStatus] = useState<"idle" | "locating" | "routing" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const jobIcon = useMemo(() => pinIcon("JOB", "#ff7a3d", "#0c0b09"), []);
  const youIcon = useMemo(() => pinIcon("YOU", "#4b6bfb", "#ffffff"), []);

  const fitPoints = useMemo<[number, number][]>(() => {
    if (route) return route.points;
    const pts: [number, number][] = [[destLat, destLng]];
    if (origin) pts.push([origin.lat, origin.lng]);
    return pts;
  }, [route, origin, destLat, destLng]);

  const getDirections = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setStatus("error");
      setError("Location isn't available on this device.");
      return;
    }
    setError(null);
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextOrigin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setOrigin(nextOrigin);
        setStatus("routing");
        try {
          const nextRoute = await fetchRoute(nextOrigin, { lat: destLat, lng: destLng });
          setRoute(nextRoute);
          setStatus("done");
        } catch {
          setRoute(null);
          setStatus("error");
          setError("Couldn't draw the road route right now. Check your connection and try again.");
        }
      },
      () => {
        setStatus("error");
        setError("Allow location access to get directions from where you are.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, [destLat, destLng]);

  const busy = status === "locating" || status === "routing";
  const straightKm = origin ? haversineKm(origin.lat, origin.lng, destLat, destLng) : null;

  return (
    <Card className="overflow-hidden p-0">
      <div className="p-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border-2 border-ink bg-flame shadow-nb-xs">
            <MapPin className="h-4.5 w-4.5" strokeWidth={2.6} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg uppercase leading-tight tracking-tight">Job location</h2>
            {address && <p className="mt-1 text-sm font-semibold leading-snug">{address}</p>}
            <p className="mt-0.5 text-xs text-muted">
              {destination.label} · {exact ? "pin placed by the customer" : `approximate pin near ${destination.label}`}
            </p>
          </div>
        </div>
      </div>

      <div className="h-[260px] w-full border-y-2 border-ink sm:h-[320px]">
        <MapContainer
          center={[destLat, destLng]}
          zoom={15}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />
          {route && (
            <>
              <Polyline positions={route.points} pathOptions={{ color: "#0c0b09", weight: 9, opacity: 0.9 }} />
              <Polyline positions={route.points} pathOptions={{ color: "#4b6bfb", weight: 4, opacity: 0.95 }} />
            </>
          )}
          {origin && <Marker position={[origin.lat, origin.lng]} icon={youIcon} interactive={false} />}
          <Marker position={[destLat, destLng]} icon={jobIcon} interactive={false} />
          <FitPoints points={fitPoints} />
        </MapContainer>
      </div>

      <div className="space-y-2.5 p-4">
        <Button
          variant="dark"
          fullWidth
          loading={busy}
          icon={<Navigation className="h-4 w-4" strokeWidth={2.6} />}
          onClick={getDirections}
        >
          {status === "locating"
            ? "Finding your location…"
            : status === "routing"
              ? "Drawing the route…"
              : route
                ? "Update route from my location"
                : "Get directions from my location"}
        </Button>

        {status === "done" && route && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink bg-zest px-3.5 py-2.5 shadow-nb-sm">
            <span className="text-sm font-bold">{formatDistance(route.distanceKm)} by road</span>
            <span className="text-sm font-bold">about {route.durationMin} min drive</span>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-bold leading-relaxed text-danger">
            {error}
            {straightKm != null
              ? ` You're about ${formatDistance(straightKm)} from the job in a straight line.`
              : ""}
          </p>
        )}

        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
          <LocateFixed className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
          Directions stay inside Hustla — the route is drawn above from your current location to the job. Nothing
          opens outside the app.
        </p>
      </div>
    </Card>
  );
}
