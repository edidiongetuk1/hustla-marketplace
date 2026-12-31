"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarDays, ClipboardList, MapPin, Plus } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { TopBar } from "@/components/ui/top-bar";
import { api, errorMessage } from "@/lib/api";
import { cn, formatCrewDate, formatNaira, formatTimeLabel } from "@/lib/format";
import { AVATAR_COLORS } from "@/lib/trades";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import type { Booking, BookingStatus } from "@/lib/types";

const ACTIVE_STATUSES: BookingStatus[] = ["REQUESTED", "ACCEPTED", "IN_PROGRESS", "COMPLETED", "DISPUTED"];

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function actionHint(booking: Booking): { label: string; accent: boolean } {
  const worker = booking.viewerRole === "WORKER";
  switch (booking.status) {
    case "REQUESTED":
      return worker ? { label: "Respond now →", accent: true } : { label: "Awaiting response", accent: false };
    case "ACCEPTED":
      return worker ? { label: "Start job →", accent: true } : { label: "View details →", accent: false };
    case "IN_PROGRESS":
      return worker ? { label: "Complete job →", accent: true } : { label: "In progress", accent: false };
    case "COMPLETED":
      return worker ? { label: "Awaiting payment", accent: false } : { label: "Pay now →", accent: true };
    case "PAID":
      return booking.myReview ? { label: "View →", accent: false } : { label: worker ? "Rate customer →" : "Rate worker →", accent: true };
    case "RATED":
      return { label: "View →", accent: false };
    case "DISPUTED":
      return { label: "Under review", accent: false };
    case "DECLINED":
    case "CANCELLED":
      return { label: "View →", accent: false };
  }
}

function BookingCard({ booking }: { booking: Booking }) {
  const isWorkerView = booking.viewerRole === "WORKER";
  const hint = actionHint(booking);
  return (
    <Link
      href={`/bookings/${booking.id}`}
      className="block h-full rounded-2xl border-2 border-ink bg-card p-4 shadow-nb transition-transform hover:-translate-y-0.5 active:translate-y-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar
            name={isWorkerView ? booking.customerName : booking.workerName}
            color={isWorkerView ? hashColor(booking.customerName) : booking.workerAvatarColor}
            photoUrl={isWorkerView ? null : booking.workerPhotoUrl}
            size="sm"
          />
          <div className="min-w-0">
            <div className="truncate font-bold leading-tight">{booking.counterpartyName}</div>
            <div className="text-xs font-semibold text-muted">
              {isWorkerView ? `Customer · ${booking.workerTradeName}` : booking.workerTradeName}
            </div>
          </div>
        </div>
        <StatusChip status={booking.status} className="shrink-0" />
      </div>

      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-ink/80">{booking.description}</p>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="h-3.5 w-3.5" strokeWidth={2.4} />
          {formatCrewDate(booking.scheduledDate)} · {formatTimeLabel(booking.scheduledTime)}
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5" strokeWidth={2.4} />
          {booking.area}
        </span>
      </div>

      <div className="mt-3 flex items-center justify-between border-t-2 border-dashed border-ink/10 pt-3">
        <div className="text-sm font-bold">
          {booking.agreedPrice != null ? (
            formatNaira(booking.agreedPrice)
          ) : booking.customerBudget != null ? (
            <span className="text-muted">Budget {formatNaira(booking.customerBudget)}</span>
          ) : (
            <span className="text-muted">No price yet</span>
          )}
        </div>
        <span className={cn("text-xs font-bold", hint.accent ? "text-ink underline decoration-2 underline-offset-2" : "text-muted")}>
          {hint.label}
        </span>
      </div>
    </Link>
  );
}

export default function BookingsPage() {
  const { user } = useAuth();
  const isWorker = user?.role === "WORKER";
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "history">("active");

  const load = useCallback((silent = false) => {
    api.bookings
      .list()
      .then((res) => {
        setBookings(res);
        setError(null);
      })
      .catch((err) => {
        if (!silent) setError(errorMessage(err));
      });
  }, []);

  const retry = () => {
    setBookings(null);
    setError(null);
    load();
  };

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);
  useAutoRefresh(refresh);

  const active = (bookings ?? []).filter((b) => ACTIVE_STATUSES.includes(b.status));
  const history = (bookings ?? []).filter((b) => !ACTIVE_STATUSES.includes(b.status));
  const shown = tab === "active" ? active : history;

  return (
    <div>
      <TopBar
        title={isWorker ? "My jobs" : "My bookings"}
        subtitle={isWorker ? "Requests and jobs from customers" : "Jobs you've requested"}
        showBack={false}
        right={
          !isWorker ? (
            <Link href="/search">
              <Button size="sm" icon={<Plus className="h-4 w-4" strokeWidth={2.8} />}>
                New
              </Button>
            </Link>
          ) : undefined
        }
      />

      <div className="px-4 pt-4 xl:px-8">
        <div className="grid grid-cols-2 gap-2.5 xl:max-w-md">
          {(
            [
              { key: "active" as const, label: "Active", count: active.length },
              { key: "history" as const, label: "History", count: history.length },
            ]
          ).map((item) => {
            const selected = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-pressed={selected}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-xl border-2 border-ink px-3 py-2.5 text-sm font-bold transition-all",
                  selected ? "bg-ink text-paper shadow-nb-sm" : "bg-card text-ink shadow-nb-sm hover:bg-paper"
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "rounded-full border-2 border-ink px-1.5 py-px text-[10px] font-bold leading-none",
                    selected ? "bg-zest text-ink" : "bg-paper text-ink"
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 pt-4 xl:px-8">
        {!bookings && !error && (
          <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2 2xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-40 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
            ))}
          </div>
        )}

        {error && (
          <EmptyState
            icon={<AlertCircle className="h-6 w-6" strokeWidth={2.5} />}
            title="Couldn't load bookings"
            description={error}
            action={<Button onClick={retry}>Try again</Button>}
          />
        )}

        {bookings && !error && shown.length === 0 && (
          <EmptyState
            icon={<ClipboardList className="h-6 w-6" strokeWidth={2.5} />}
            title={tab === "active" ? (isWorker ? "No active jobs" : "No active bookings") : "Nothing in history yet"}
            description={
              tab === "active"
                ? isWorker
                  ? "New requests from customers will appear here. Keep your availability on so customers can find you."
                  : "Find a verified worker near you and send your first booking request."
                : "Completed, paid, declined and cancelled bookings will show up here."
            }
            action={
              tab === "active" && !isWorker ? (
                <Link href="/search">
                  <Button>Find a worker</Button>
                </Link>
              ) : tab === "active" && isWorker ? (
                <Link href="/worker">
                  <Button>Go to dashboard</Button>
                </Link>
              ) : undefined
            }
          />
        )}

        {bookings && !error && shown.length > 0 && (
          <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2 2xl:grid-cols-3">
            {shown.map((booking) => (
              <BookingCard key={booking.id} booking={booking} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
