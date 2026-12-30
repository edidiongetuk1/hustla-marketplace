"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, List, Map as MapIcon, SearchX, ShieldCheck } from "lucide-react";
import { WorkerMap } from "@/components/map/worker-map-loader";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FullScreenLoader } from "@/components/ui/spinner";
import { WorkerCard } from "@/components/worker-card";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { getTrade } from "@/lib/trades";
import type { SearchResult, SearchSort } from "@/lib/types";

const SORTS: { value: SearchSort; label: string }[] = [
  { value: "nearest", label: "Nearest" },
  { value: "rating", label: "Top rated" },
  { value: "available", label: "Available now" },
];

function ResultsSkeleton() {
  return (
    <div className="space-y-3.5 px-4 pt-4 lg:px-8">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex animate-pulse-soft gap-3 rounded-2xl border-2 border-ink bg-card p-3.5 shadow-nb">
          <div className="h-16 w-16 shrink-0 rounded-xl bg-line" />
          <div className="flex-1 space-y-2 py-1">
            <div className="h-4 w-1/2 rounded bg-line" />
            <div className="h-3 w-2/3 rounded bg-line" />
            <div className="h-3 w-1/3 rounded bg-line" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultsInner() {
  const searchParams = useSearchParams();
  const tradeId = searchParams.get("trade") ?? "";
  const area = searchParams.get("area") ?? "";
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");
  const trade = getTrade(tradeId);

  const [sort, setSort] = useState<SearchSort>("nearest");
  const [view, setView] = useState<"list" | "map">("list");
  const [result, setResult] = useState<{
    key: string;
    data: SearchResult | null;
    error: string | null;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const lat = latParam != null && latParam !== "" ? Number(latParam) : undefined;
  const lng = lngParam != null && lngParam !== "" ? Number(lngParam) : undefined;

  const queryKey = `${tradeId}|${area}|${lat ?? ""}|${lng ?? ""}|${sort}|${attempt}`;
  const loading = !!trade && (result === null || result.key !== queryKey);
  const data = result && result.key === queryKey ? result.data : null;
  const error = !trade
    ? "Pick a trade to search for."
    : result && result.key === queryKey
      ? result.error
      : null;

  useEffect(() => {
    if (!trade) return;
    let cancelled = false;
    api.workers
      .search({
        tradeId,
        area: area || undefined,
        lat: lat !== undefined && Number.isFinite(lat) ? lat : undefined,
        lng: lng !== undefined && Number.isFinite(lng) ? lng : undefined,
        sort,
      })
      .then((res) => {
        if (!cancelled) setResult({ key: queryKey, data: res, error: null });
      })
      .catch((err) => {
        if (!cancelled) setResult({ key: queryKey, data: null, error: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [trade, queryKey, tradeId, area, lat, lng, sort]);

  const workers = data?.workers ?? [];
  const center = data?.center ?? null;

  return (
    <div>
      <TopBar
        title={trade ? `${trade.plural} near you` : "Search"}
        subtitle={
          loading
            ? "Finding verified workers…"
            : data?.center
              ? `${data.workers.length} verified · near ${data.center.label}`
              : undefined
        }
        backHref="/search"
        right={
          <span className="lg:hidden">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setView((v) => (v === "list" ? "map" : "list"))}
              icon={view === "list" ? <MapIcon className="h-3.5 w-3.5" strokeWidth={2.6} /> : <List className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              {view === "list" ? "Map" : "List"}
            </Button>
          </span>
        }
      />

      {!loading && !error && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 pt-4 lg:px-8">
          {SORTS.map((option) => {
            const active = sort === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setSort(option.value)}
                aria-pressed={active}
                className={cn(
                  "shrink-0 rounded-full border-2 border-ink px-3.5 py-1.5 text-xs font-bold transition-all",
                  active ? "bg-ink text-paper" : "bg-card shadow-nb-sm hover:bg-paper"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      {loading && <ResultsSkeleton />}

      {!loading && error && (
        <div className="px-4 pt-5 lg:px-8">
          {trade ? (
            <EmptyState
              icon={<AlertCircle className="h-6 w-6" strokeWidth={2.5} />}
              title="Couldn't load workers"
              description={error}
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
                  <Link href="/search">
                    <Button variant="secondary">Change search</Button>
                  </Link>
                </div>
              }
            />
          ) : (
            <EmptyState
              icon={<SearchX className="h-6 w-6" strokeWidth={2.5} />}
              title="Nothing to search yet"
              description={error}
              action={
                <Link href="/search">
                  <Button>Back to search</Button>
                </Link>
              }
            />
          )}
        </div>
      )}

      {!loading && !error && data && workers.length === 0 && (
        <div className="px-4 pt-5 lg:px-8">
          <EmptyState
            icon={<SearchX className="h-6 w-6" strokeWidth={2.5} />}
            title={`No ${trade?.plural.toLowerCase() ?? "workers"} here yet`}
            description={`We couldn't find any verified ${trade?.plural.toLowerCase() ?? "workers"} near ${center?.label ?? area}. We're onboarding workers area by area — try a nearby area or another trade.`}
            action={
              <Link href="/search">
                <Button>Change trade or area</Button>
              </Link>
            }
          />
        </div>
      )}

      {!loading && !error && data && center && workers.length > 0 && (
        <div className="px-4 pt-4 lg:px-8">
          <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            <div className={cn("space-y-3.5", view === "map" && "hidden lg:block")}>
              {workers.map((worker) => (
                <WorkerCard key={worker.id} worker={worker} highlight={worker.id === selectedId} />
              ))}
              <div className="flex items-center justify-center gap-1.5 pt-1.5 text-xs font-semibold text-muted">
                <ShieldCheck className="h-4 w-4" strokeWidth={2.4} />
                Only ID-verified workers are listed on Hustla.
              </div>
            </div>

            <div className={cn("lg:sticky lg:top-24", view === "list" && "hidden lg:block")}>
              <WorkerMap
                center={center}
                workers={workers}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
              <p className="mt-3 text-center text-xs font-semibold text-muted">
                Tap a price pin to see the worker{view === "map" ? ", or switch to List view." : "."}
              </p>
              {selectedId && (
                <div className="mt-3 lg:hidden">
                  {(() => {
                    const selected = workers.find((w) => w.id === selectedId);
                    return selected ? <WorkerCard worker={selected} highlight /> : null;
                  })()}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ResultsPage() {
  return (
    <Suspense fallback={<FullScreenLoader label="Finding workers…" />}>
      <ResultsInner />
    </Suspense>
  );
}
