"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CalendarDays, MapPin, ShieldCheck, Star } from "lucide-react";
import { TradeIcon } from "@/components/trade-icon";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Stars } from "@/components/ui/stars";
import { TopBar } from "@/components/ui/top-bar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { api, errorMessage } from "@/lib/api";
import { AVATAR_COLORS } from "@/lib/trades";
import { cn, formatDate, formatNaira, timeAgo } from "@/lib/format";
import { getTrade } from "@/lib/trades";
import type { WorkerProfile } from "@/lib/types";

function authorColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function ProfileSkeleton() {
  return (
    <div className="space-y-4 px-4 pt-5 xl:px-8">
      <div className="h-44 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
      <div className="h-28 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
      <div className="h-40 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
    </div>
  );
}

export function WorkerProfileView({ id }: { id: string }) {
  const router = useRouter();
  const [worker, setWorker] = useState<WorkerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => {
    api.workers
      .get(id)
      .then((res) => {
        setWorker(res);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load, attempt]);

  const retry = () => {
    setLoading(true);
    setError(null);
    setAttempt((n) => n + 1);
  };

  const trade = worker ? getTrade(worker.tradeId) : undefined;

  if (loading) {
    return (
      <div>
        <TopBar title="Worker profile" backHref="/search" />
        <ProfileSkeleton />
      </div>
    );
  }

  if (error || !worker) {
    return (
      <div>
        <TopBar title="Worker profile" backHref="/search" />
        <div className="px-4 pt-6 xl:px-8">
          <EmptyState
            icon={<AlertCircle className="h-6 w-6" strokeWidth={2.5} />}
            title="Worker not available"
            description={error ?? "We couldn't find this worker. They may have been removed."}
            action={
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button onClick={retry}>Try again</Button>
                <Link href="/search">
                  <Button variant="secondary">Back to search</Button>
                </Link>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const firstName = worker.name.split(" ")[0];
  const place = worker.city && worker.city !== worker.area ? `${worker.area}, ${worker.city}` : worker.area;

  return (
    <div>
      <TopBar title={worker.tradeName} subtitle={place} />

      <div className="px-4 pt-4 xl:px-8">
        <div className="flex flex-col gap-4 xl:grid xl:grid-cols-2 xl:items-start xl:gap-6">
          <div className="space-y-4">
        {/* HERO */}
        <Card className="p-5">
          <div className="flex items-start gap-4">
            <Avatar name={worker.name} color={worker.avatarColor} photoUrl={worker.photoUrl} size="xl" />
            <div className="min-w-0 flex-1 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl uppercase leading-none tracking-tight">{worker.name}</h1>
                {worker.verified && <VerifiedBadge size="sm" />}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral">
                  {trade && <TradeIcon icon={trade.icon} className="h-3 w-3" />}
                  {worker.tradeName}
                </Badge>
                <Badge tone={worker.available ? "lime" : "muted"}>
                  {worker.available ? "Available now" : "Not available"}
                </Badge>
              </div>
              <div className="mt-3 inline-flex items-baseline gap-1 rounded-xl border-2 border-ink bg-sun px-3 py-1.5 shadow-nb-sm">
                <span className="text-xs font-bold uppercase">From</span>
                <span className="font-display text-lg leading-none">{formatNaira(worker.rateFrom)}</span>
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-3 divide-x-2 divide-ink rounded-xl border-2 border-ink bg-paper">
            <div className="px-2 py-3 text-center">
              <div className="flex items-center justify-center gap-1 font-display text-xl leading-none">
                {worker.rating != null ? (
                  <>
                    {worker.rating.toFixed(1)}
                    <Star className="h-4 w-4 fill-sun text-ink" strokeWidth={2.4} />
                  </>
                ) : (
                  "New"
                )}
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted">
                {worker.ratingsCount > 0 ? `${worker.ratingsCount} review${worker.ratingsCount === 1 ? "" : "s"}` : "No reviews yet"}
              </div>
            </div>
            <div className="px-2 py-3 text-center">
              <div className="font-display text-xl leading-none">{worker.jobsCompleted}</div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted">Jobs done</div>
            </div>
            <div className="px-2 py-3 text-center">
              <div className="inline-flex items-center gap-1 font-display text-base leading-none">
                <MapPin className="h-4 w-4" strokeWidth={2.6} />
                {worker.area}
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted">
                {worker.city === worker.area ? "Nigeria" : worker.city}
              </div>
            </div>
          </div>
        </Card>

        {/* ABOUT */}
        <Card className="p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">About</h2>
          <p className="mt-2 leading-relaxed text-ink/80">{worker.bio}</p>
          <div className="mt-4 flex items-center gap-2 border-t-2 border-dashed border-ink/15 pt-3 text-xs font-semibold text-muted">
            <CalendarDays className="h-4 w-4" strokeWidth={2.4} />
            On Hustla since {formatDate(worker.memberSince, true)}
          </div>
        </Card>

        {/* PORTFOLIO */}
        <Card className="p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">Past work</h2>
          {worker.portfolio.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No photos added yet.</p>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {worker.portfolio.map((item) => (
                <figure key={item.id} className="overflow-hidden rounded-xl border-2 border-ink bg-card shadow-nb-sm">
                  <div
                    className="flex aspect-square items-center justify-center overflow-hidden"
                    style={{ backgroundColor: item.color }}
                  >
                    {item.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.url} alt={item.label} className="h-full w-full object-cover" />
                    ) : trade ? (
                      <TradeIcon icon={trade.icon} className="h-9 w-9 text-ink/80" />
                    ) : null}
                  </div>
                  <figcaption className="truncate border-t-2 border-ink bg-card px-1.5 py-1 text-[10px] font-bold">
                    {item.label}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </Card>
          </div>

          <div className="space-y-4">
        {/* REVIEWS */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg uppercase tracking-tight">Reviews</h2>
            {worker.rating != null && (
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Stars value={worker.rating} size="sm" />
                {worker.rating.toFixed(1)}
              </span>
            )}
          </div>
          {worker.reviews.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              No reviews yet. {firstName} is building their record — be the first to book and rate.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {worker.reviews.slice(0, 8).map((review) => (
                <article key={review.id} className="rounded-xl border-2 border-ink bg-paper p-3.5 shadow-nb-xs">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-ink text-[11px] font-bold"
                      style={{ backgroundColor: authorColor(review.authorName) }}
                      aria-hidden
                    >
                      {review.authorName
                        .split(" ")
                        .map((p) => p[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold leading-tight">{review.authorName}</div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <Stars value={review.rating} size="sm" />
                        <span className="text-[11px] font-semibold text-muted">{timeAgo(review.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  {review.comment && <p className="mt-2 text-sm leading-relaxed text-ink/80">{review.comment}</p>}
                </article>
              ))}
              {worker.reviews.length > 8 && (
                <p className="text-center text-xs font-semibold text-muted">
                  Showing the 8 most recent of {worker.reviews.length} reviews.
                </p>
              )}
            </div>
          )}
        </Card>

        <div className="flex items-start gap-2 rounded-xl border-2 border-ink bg-paper px-3.5 py-3 text-xs text-ink/70">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
          <span>
            <span className="font-bold text-ink">Identity verified by Hustla.</span> Verification confirms{" "}
            {firstName}&apos;s identity — it does not guarantee skill or behaviour. Ratings come only
            from completed bookings.
          </span>
        </div>

        {/* STICKY CTA */}
        <div className={cn("sticky bottom-24 z-20 pt-1 xl:bottom-6")}>
          <Button
            size="lg"
            fullWidth
            className="shadow-nb-lg"
            onClick={() => router.push(`/book/${worker.id}`)}
            icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}
          >
            Book {firstName} · from {formatNaira(worker.rateFrom)}
          </Button>
        </div>
        <p className="pb-2 text-center text-[11px] text-muted">
          You only pay after the job is completed. Questions? Call {firstName} after booking is accepted.
        </p>
          </div>
        </div>
      </div>
    </div>
  );
}
