"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeCheck, CalendarCheck, LocateFixed, MapPin, Search, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { TradeTile } from "@/components/trade-icon";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { AREAS, areaLabel, findArea, nearestArea } from "@/lib/areas";
import { cn } from "@/lib/format";
import { TRADES } from "@/lib/trades";

const LOCATION_KEY = "hustla_location_v1";

interface SavedLocation {
  area: string;
  lat?: number;
  lng?: number;
}

function readSavedLocation(): SavedLocation | null {
  try {
    const raw = window.localStorage.getItem(LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLocation>;
    if (typeof parsed.area !== "string" || !parsed.area.trim()) return null;
    return {
      area: parsed.area,
      lat: typeof parsed.lat === "number" ? parsed.lat : undefined,
      lng: typeof parsed.lng === "number" ? parsed.lng : undefined,
    };
  } catch {
    return null;
  }
}

function saveLocation(next: SavedLocation) {
  try {
    window.localStorage.setItem(LOCATION_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable (private mode); location just won't be remembered.
  }
}

export default function SearchPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();
  const [tradeId, setTradeId] = useState("");
  const [area, setArea] = useState("");
  const [geo, setGeo] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = readSavedLocation();
    if (!saved) return;
    // Deferred so the first client render matches the server HTML before restoring.
    const timer = window.setTimeout(() => {
      setArea(saved.area);
      if (saved.lat !== undefined && saved.lng !== undefined) {
        setGeo({ lat: saved.lat, lng: saved.lng, label: saved.area });
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleGps = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast("Location isn't available on this device. Type your area instead.", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const label = nearestArea(latitude, longitude).name;
        setGeo({ lat: latitude, lng: longitude, label });
        setArea(label);
        setError(null);
        setLocating(false);
        saveLocation({ area: label, lat: latitude, lng: longitude });
        toast(`Location found — near ${label}`, "success");
      },
      () => {
        setLocating(false);
        toast("Couldn't get your location. Type your area instead.", "error");
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!tradeId) {
      setError("Pick the trade you need first.");
      return;
    }
    const params = new URLSearchParams();
    params.set("trade", tradeId);
    const typed = area.trim();
    if (geo && typed === geo.label) {
      params.set("lat", String(geo.lat));
      params.set("lng", String(geo.lng));
      params.set("area", geo.label);
      saveLocation({ area: geo.label, lat: geo.lat, lng: geo.lng });
    } else {
      if (!typed) {
        setError("Enter your area or tap Use GPS.");
        return;
      }
      if (!findArea(typed)) {
        setError("We couldn't find that area. Pick one from the suggestions or use your location.");
        return;
      }
      saveLocation({ area: typed });
      params.set("area", typed);
    }
    router.push(`/search/results?${params.toString()}`);
  };

  const firstName = user?.name.split(" ")[0] ?? "there";
  const typed = area.trim();
  const usingGps = geo !== null && typed === geo.label;
  const resolved = usingGps && geo ? findArea(geo.label) : typed ? findArea(typed) : null;

  return (
    <div>
      <header className="flex items-center justify-between px-4 pb-4 pt-[calc(env(safe-area-inset-top)+1rem)] xl:hidden">
        <Logo href={null} />
        {user && (
          <Link href="/account" aria-label="Your account">
            <Avatar name={user.name} color="#ffd23f" size="sm" />
          </Link>
        )}
      </header>

      <main className="px-4 xl:px-8 xl:pt-8">
        <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start xl:gap-10">
          <div>
        <p className="text-sm font-bold text-muted">Hi {firstName}</p>
        <h1 className="mt-1 font-display text-3xl uppercase leading-[1.02] tracking-tight">
          Who do you
          <br />
          need <span className="relative inline-block">today?<span className="absolute inset-x-[-3px] bottom-0.5 z-[-1] h-[42%] -rotate-1 bg-zest" /></span>
        </h1>

        <form onSubmit={handleSubmit} className="mt-6 space-y-6 xl:mt-8 xl:max-w-2xl" noValidate>
          <div>
            <span className="mb-2 block text-sm font-bold">
              Pick a trade<span className="text-danger"> *</span>
            </span>
            <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-3">
              {TRADES.map((trade) => {
                const active = tradeId === trade.id;
                return (
                  <button
                    key={trade.id}
                    type="button"
                    onClick={() => {
                      setTradeId(trade.id);
                      setError(null);
                    }}
                    aria-pressed={active}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border-2 border-ink p-2 text-left text-[13px] font-bold leading-tight transition-all sm:gap-2.5 sm:p-2.5 sm:text-sm",
                      active ? "-translate-y-0.5 bg-zest shadow-nb" : "bg-card shadow-nb-sm hover:bg-paper"
                    )}
                  >
                    <TradeTile icon={trade.icon} color={trade.color} size="sm" />
                    <span className="min-w-0 flex-1 break-words">{trade.name}</span>
                    <span
                      className={cn(
                        "grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 border-ink",
                        active ? "bg-ink" : "bg-card"
                      )}
                    >
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-zest" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-sm font-bold">
              Where do you need them?<span className="text-danger"> *</span>
            </span>
            <div className="flex items-stretch gap-2.5">
              <Input
                value={area}
                onChange={(e) => {
                  setArea(e.target.value);
                  setGeo(null);
                }}
                placeholder="e.g. Calabar"
                list="search-area-list"
                aria-label="Your area"
                className="flex-1"
              />
              <Button
                variant="secondary"
                onClick={handleGps}
                loading={locating}
                icon={<LocateFixed className="h-4 w-4" strokeWidth={2.6} />}
                className="shrink-0"
              >
                {locating ? "Locating…" : "Use GPS"}
              </Button>
            </div>
            <datalist id="search-area-list">
              {AREAS.map((a) => (
                <option key={`${a.city}-${a.name}`} value={a.name}>
                  {a.city}
                </option>
              ))}
            </datalist>
            {usingGps && geo ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-zest px-2.5 py-1 text-xs font-bold">
                <LocateFixed className="h-3.5 w-3.5" strokeWidth={2.6} /> Using your location
                {resolved ? ` · ${areaLabel(resolved)}` : ""}
              </p>
            ) : resolved ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-card px-2.5 py-1 text-xs font-bold">
                <MapPin className="h-3.5 w-3.5" strokeWidth={2.6} /> {areaLabel(resolved)}
              </p>
            ) : null}
          </div>

          {error && (
            <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
              {error}
            </div>
          )}

          <Button type="submit" size="lg" fullWidth icon={<Search className="h-5 w-5" strokeWidth={2.8} />}>
            Find workers
          </Button>
        </form>
          </div>

          <aside className="mt-8 xl:sticky xl:top-8 xl:mt-16">
            <div className="grid grid-cols-3 gap-2.5 xl:grid-cols-1 xl:gap-3.5">
              {[
                { icon: BadgeCheck, label: "ID-checked workers only", color: "bg-zest" },
                { icon: CalendarCheck, label: "Book in minutes", color: "bg-sun" },
                { icon: ShieldCheck, label: "Pay on completion", color: "bg-[#7dd3fc]" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="rounded-xl border-2 border-ink bg-card p-3 text-center shadow-nb-sm xl:flex xl:items-center xl:gap-3 xl:p-4 xl:text-left"
                  >
                    <span className={cn("mx-auto grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 border-ink xl:mx-0", item.color)}>
                      <Icon className="h-4.5 w-4.5" strokeWidth={2.5} />
                    </span>
                    <p className="mt-2 text-[11px] font-bold leading-tight xl:mt-0 xl:text-sm">{item.label}</p>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
