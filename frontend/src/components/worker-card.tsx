import Link from "next/link";
import { MapPin, Star } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { cn, formatNaira } from "@/lib/format";
import type { WorkerSummary } from "@/lib/types";

export function WorkerCard({ worker, highlight = false }: { worker: WorkerSummary; highlight?: boolean }) {
  return (
    <Link
      href={`/workers/${worker.id}`}
      className={cn(
        "block rounded-2xl border-2 border-ink bg-card p-3.5 shadow-nb transition-transform hover:-translate-y-0.5 active:translate-y-0",
        highlight && "ring-4 ring-volt/40"
      )}
    >
      <div className="flex gap-3">
        <Avatar name={worker.name} color={worker.avatarColor} photoUrl={worker.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="truncate font-display text-base uppercase leading-tight tracking-tight">
                  {worker.name}
                </h3>
                {worker.verified && <VerifiedBadge size="sm" />}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-semibold text-muted">
                <span>{worker.tradeName}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-0.5">
                  <MapPin className="h-3 w-3" strokeWidth={2.6} />
                  {worker.area}
                </span>
              </div>
            </div>
            <Badge tone={worker.available ? "lime" : "muted"} className="shrink-0">
              {worker.available ? "Available" : "Busy"}
            </Badge>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
            {worker.rating != null ? (
              <>
                <span className="inline-flex items-center gap-1 font-bold">
                  <Star className="h-3.5 w-3.5 fill-sun text-ink" strokeWidth={2.4} />
                  {worker.rating.toFixed(1)}
                </span>
                <span className="font-semibold text-muted">({worker.ratingsCount})</span>
              </>
            ) : (
              <span className="rounded-md border-2 border-ink bg-sun px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none">
                New
              </span>
            )}
            <span className="text-muted" aria-hidden>
              ·
            </span>
            <span className="font-semibold text-muted">
              {worker.jobsCompleted} job{worker.jobsCompleted === 1 ? "" : "s"} done
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">From {formatNaira(worker.rateFrom)}</div>
              {worker.distanceKm != null && (
                <div className="text-[11px] font-semibold text-muted">{worker.distanceKm.toFixed(1)} km away</div>
              )}
            </div>
            <span className="inline-flex shrink-0 items-center rounded-lg border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-paper">
              View
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
