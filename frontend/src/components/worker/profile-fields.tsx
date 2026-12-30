"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, LocateFixed, X } from "lucide-react";
import { TradeTile } from "@/components/trade-icon";
import { useToast } from "@/components/providers/toast-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api } from "@/lib/api";
import { AREAS, findArea, nearestArea, type AreaEntry } from "@/lib/areas";
import { cn, randomId } from "@/lib/format";
import { prepareImage } from "@/lib/image";
import { TILE_COLORS, TRADES } from "@/lib/trades";
import type { PortfolioItem } from "@/lib/types";

export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
}

function uploadErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Couldn't upload that photo. Try another one.";
}

export function TradePicker({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (tradeId: string) => void;
  invalid?: boolean;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-2.5", invalid && "rounded-xl ring-2 ring-danger/60 ring-offset-4 ring-offset-card")}>
      {TRADES.map((trade) => {
        const active = value === trade.id;
        return (
          <button
            key={trade.id}
            type="button"
            onClick={() => onChange(trade.id)}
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
  );
}

export function AreaPicker({
  value,
  onChange,
  geo,
  onGeoChange,
  datalistId,
  label = "Your service area",
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  geo: GeoPoint | null;
  onGeoChange: (geo: GeoPoint | null) => void;
  datalistId: string;
  label?: string;
  error?: string | null;
}) {
  const { toast } = useToast();
  const [locating, setLocating] = useState(false);

  const handleGps = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast("Location isn't available on this device. Type your area instead.", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const near = nearestArea(pos.coords.latitude, pos.coords.longitude);
        onGeoChange({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: near.name });
        onChange(near.name);
        setLocating(false);
        toast(`Location found — near ${near.name}`, "success");
      },
      () => {
        setLocating(false);
        toast("Couldn't get your location. Type your area instead.", "error");
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
    );
  };

  const trimmed = value.trim();
  const usingGps = !!geo && trimmed === geo.label;
  const matched: AreaEntry | null = usingGps && geo ? findArea(geo.label) : findArea(trimmed);
  const cityName = matched?.city ?? (usingGps && geo ? nearestArea(geo.lat, geo.lng).city : null);

  return (
    <Field
      label={label}
      htmlFor={`${datalistId}-input`}
      required
      error={error}
      hint="Customers searching around this area will see you. Pick an area you can comfortably travel to."
    >
      <div className="flex items-stretch gap-2.5">
        <Input
          id={`${datalistId}-input`}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            onGeoChange(null);
          }}
          placeholder="e.g. Calabar"
          list={datalistId}
          className="flex-1"
          invalid={!!error}
          autoComplete="off"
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
      <datalist id={datalistId}>
        {AREAS.map((a) => (
          <option key={`${a.city}-${a.name}`} value={a.name}>
            {a.city}
          </option>
        ))}
      </datalist>
      {matched ? (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-zest px-2.5 py-1 text-xs font-bold">
          {usingGps && <LocateFixed className="h-3.5 w-3.5" strokeWidth={2.6} />}
          {usingGps ? "Using your current location · " : ""}
          {matched.name}
          {cityName ? `, ${cityName}` : ""}
        </p>
      ) : trimmed ? (
        <p className="mt-2 text-xs text-muted">Pick one of the suggested areas so we can place you on the map.</p>
      ) : null}
    </Field>
  );
}

export function ProfilePhotoPicker({
  name,
  color,
  photoUrl,
  onChange,
}: {
  name: string;
  color: string;
  photoUrl: string | null;
  onChange: (url: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const prepared = await prepareImage(file, { maxDim: 600, quality: 0.85 });
      const res = await api.uploads.image(prepared);
      onChange(res.url);
    } catch (err) {
      setError(uploadErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <Avatar name={name} color={color} photoUrl={photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              icon={<Camera className="h-3.5 w-3.5" strokeWidth={2.4} />}
              onClick={() => fileRef.current?.click()}
            >
              {photoUrl ? "Change photo" : "Add photo"}
            </Button>
            {photoUrl && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
                Remove
              </Button>
            )}
          </div>
          <p className="mt-1.5 text-xs text-muted">Optional. A clear photo of your face builds customer trust.</p>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void handleFile(file);
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-xs font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function PortfolioEditor({
  items,
  onChange,
}: {
  items: PortfolioItem[];
  onChange: (items: PortfolioItem[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canAdd = items.length < 6;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const prepared = await prepareImage(file, { maxDim: 1200, quality: 0.8 });
      const res = await api.uploads.image(prepared);
      onChange([
        ...items,
        {
          id: randomId("p"),
          url: res.url,
          label: "",
          color: TILE_COLORS[items.length % TILE_COLORS.length],
        },
      ]);
    } catch (err) {
      setError(uploadErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const updateLabel = (id: string, label: string) => {
    onChange(items.map((item) => (item.id === id ? { ...item, label: label.slice(0, 40) } : item)));
  };

  const remove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        {items.map((item) => (
          <div key={item.id} className="overflow-hidden rounded-xl border-2 border-ink bg-card shadow-nb-sm">
            <div className="relative aspect-[4/3] bg-paper">
              {item.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.url} alt={item.label || "Past work"} className="h-full w-full object-cover" />
              ) : (
                <span className="grid h-full w-full place-items-center text-xs font-bold text-muted">No photo</span>
              )}
              <button
                type="button"
                onClick={() => remove(item.id)}
                aria-label="Remove photo"
                className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-lg border-2 border-ink bg-card shadow-nb-xs transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
              >
                <X className="h-4 w-4" strokeWidth={2.8} />
              </button>
            </div>
            <div className="border-t-2 border-ink p-1.5">
              <Input
                value={item.label}
                onChange={(e) => updateLabel(item.id, e.target.value)}
                placeholder="e.g. Kitchen sink fix"
                aria-label="Photo caption"
                maxLength={40}
                className="px-2 py-1.5 text-xs shadow-none"
              />
            </div>
          </div>
        ))}

        {canAdd && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-ink/50 bg-card p-3 text-center transition-colors hover:border-ink hover:bg-paper disabled:opacity-60"
          >
            {busy ? (
              <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-ink border-t-transparent" />
            ) : (
              <ImagePlus className="h-6 w-6" strokeWidth={2.3} />
            )}
            <span className="text-xs font-bold leading-tight">{busy ? "Uploading…" : "Add a photo"}</span>
            <span className="text-[10px] text-muted">{items.length}/6 added</span>
          </button>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void handleFile(file);
        }}
      />

      {error && (
        <p role="alert" className="mt-2 text-xs font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
