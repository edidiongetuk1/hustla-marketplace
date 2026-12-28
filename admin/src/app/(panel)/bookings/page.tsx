"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ChevronRight, MapPin, Phone, RefreshCw, Search } from "lucide-react";
import { adminApi, errorMessage } from "@/lib/api";
import {
  cn,
  formatDateTime,
  formatNaira,
  formatPhone,
  formatTimeLabel,
  formatVisitDate,
  timeAgo,
} from "@/lib/format";
import {
  BOOKING_STATUSES,
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  DISPUTE_OUTCOME_LABEL,
  DISPUTE_OUTCOME_TONE,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
} from "@/lib/labels";
import type { AdminBooking, BookingStatus } from "@/lib/types";
import { useAdminQuery } from "@/lib/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorBanner, PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/spinner";
import { Timeline } from "@/components/ui/timeline";

type StatusFilter = "ALL" | BookingStatus;

const LABEL = "text-[10px] font-bold uppercase tracking-wider text-muted";

function MoneyCell({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="rounded-xl border-2 border-ink bg-paper px-3 py-2">
      <p className={LABEL}>{label}</p>
      <p className={cn("mt-0.5", bold ? "font-display text-base" : "text-sm font-bold")}>{value}</p>
    </div>
  );
}

function BookingDetail({ booking }: { booking: AdminBooking }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={BOOKING_STATUS_TONE[booking.status]}>{BOOKING_STATUS_LABEL[booking.status]}</Badge>
        {booking.statusBeforeDispute && (
          <Badge tone="neutral">Was {BOOKING_STATUS_LABEL[booking.statusBeforeDispute]}</Badge>
        )}
        {booking.disputeOutcome && (
          <Badge tone={DISPUTE_OUTCOME_TONE[booking.disputeOutcome]}>
            {DISPUTE_OUTCOME_LABEL[booking.disputeOutcome]}
          </Badge>
        )}
        {booking.paymentStatus && (
          <Badge tone={PAYMENT_STATUS_TONE[booking.paymentStatus]}>
            Payment {PAYMENT_STATUS_LABEL[booking.paymentStatus]}
          </Badge>
        )}
        <span className="ml-auto text-xs font-medium text-muted">Updated {timeAgo(booking.updatedAt)}</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className={LABEL}>Customer</p>
              <p className="mt-0.5 font-bold">{booking.customerName}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-muted">
                <Phone className="h-3.5 w-3.5" /> {formatPhone(booking.customerPhone)}
              </p>
            </div>
            <div>
              <p className={LABEL}>Worker</p>
              <p className="mt-0.5 font-bold">{booking.workerName}</p>
              <p className="mt-0.5 text-muted">
                {booking.workerTradeName} · {booking.workerId}
              </p>
            </div>
          </div>

          <div>
            <p className={LABEL}>Visit</p>
            <p className="mt-0.5 font-bold">
              {formatVisitDate(booking.scheduledDate)} at {formatTimeLabel(booking.scheduledTime)}
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-muted">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {booking.address}
                <span className="block text-xs">Area: {booking.area}</span>
              </span>
            </p>
          </div>

          <div>
            <p className={LABEL}>Job description</p>
            <p className="mt-1 rounded-xl border-2 border-ink bg-card px-3 py-2 leading-relaxed">
              {booking.description}
            </p>
          </div>

          {booking.cancelReason && (
            <p className="rounded-xl border-2 border-ink bg-card px-3 py-2">
              <span className="font-bold">Cancel reason: </span>
              {booking.cancelReason}
            </p>
          )}
          {booking.declineReason && (
            <p className="rounded-xl border-2 border-ink bg-card px-3 py-2">
              <span className="font-bold">Decline reason: </span>
              {booking.declineReason}
            </p>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <p className={cn(LABEL, "mb-1.5")}>Money</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MoneyCell label="Budget" value={formatNaira(booking.customerBudget)} />
              <MoneyCell label="Agreed price" value={formatNaira(booking.agreedPrice)} bold />
              <MoneyCell label="Commission (10%)" value={formatNaira(booking.commission)} />
              <MoneyCell label="Worker payout" value={formatNaira(booking.workerPayout)} />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border-2 border-ink bg-card px-3 py-2 text-sm">
              <p className={LABEL}>Payment reference</p>
              <p className="mt-0.5 font-bold">{booking.paymentReference ?? "—"}</p>
              <p className="text-xs text-muted">Paid {booking.paidAt ? formatDateTime(booking.paidAt) : "—"}</p>
            </div>
            <div className="rounded-xl border-2 border-ink bg-card px-3 py-2 text-sm">
              <p className={LABEL}>Booking ID</p>
              <p className="mt-0.5 font-bold">{booking.id}</p>
              <p className="text-xs text-muted">Created {formatDateTime(booking.createdAt)}</p>
            </div>
          </div>

          {booking.disputedAt && (
            <div className="space-y-1.5 rounded-xl border-2 border-ink bg-sun px-4 py-3 text-sm shadow-nb-sm">
              <p className={cn(LABEL, "text-ink/70")}>Dispute · reported {timeAgo(booking.disputedAt)}</p>
              <p className="font-bold leading-relaxed">{booking.disputeReason ?? "No reason recorded."}</p>
              <p className="text-xs">
                Status before dispute:{" "}
                <span className="font-bold">
                  {booking.statusBeforeDispute ? BOOKING_STATUS_LABEL[booking.statusBeforeDispute] : "—"}
                </span>
              </p>
              {booking.resolvedAt ? (
                <p className="text-xs">
                  Resolved {formatDateTime(booking.resolvedAt)} ·{" "}
                  <span className="font-bold">
                    {booking.disputeOutcome ? DISPUTE_OUTCOME_LABEL[booking.disputeOutcome] : "—"}
                  </span>
                </p>
              ) : (
                <p className="text-xs font-bold">Awaiting an admin decision — resolve it in Disputes.</p>
              )}
              {booking.disputeNote && (
                <p className="text-xs">
                  <span className="font-bold">Note: </span>
                  {booking.disputeNote}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div>
        <p className={cn(LABEL, "mb-1.5")}>Timeline</p>
        <Timeline
          events={[
            { label: "Requested", at: booking.createdAt },
            { label: "Accepted", at: booking.acceptedAt },
            { label: "Started", at: booking.startedAt },
            { label: "Completed", at: booking.completedAt },
            { label: "Paid", at: booking.paidAt },
            { label: "Rated", at: booking.ratedAt },
            { label: "Declined", at: booking.declinedAt },
            { label: "Cancelled", at: booking.cancelledAt },
            { label: "Disputed", at: booking.disputedAt },
            { label: "Resolved", at: booking.resolvedAt },
          ]}
        />
      </div>
    </div>
  );
}

export default function BookingsPage() {
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(q.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [q]);

  const { data, loading, error, reload } = useAdminQuery<{ bookings: AdminBooking[] }>(
    `bookings:${status}:${query}`,
    () => adminApi.bookings(status, query)
  );
  const items = data?.bookings ?? null;

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailResult, setDetailResult] = useState<{
    id: string;
    booking: AdminBooking | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!detailId) return;
    let cancelled = false;
    adminApi.booking(detailId).then(
      (result) => {
        if (!cancelled) setDetailResult({ id: detailId, booking: result, error: null });
      },
      (err) => {
        if (!cancelled) setDetailResult({ id: detailId, booking: null, error: errorMessage(err) });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [detailId]);

  const detailCurrent = detailResult && detailResult.id === detailId ? detailResult : null;
  const detail = detailCurrent?.booking ?? null;
  const detailError = detailCurrent?.error ?? null;
  const detailLoading = !!detailId && !detailCurrent;

  return (
    <div>
      <PageHeader
        title="Bookings"
        description="Every job requested on Hustla, from first request to rating. Filter by status or search by reference, customer, worker or area."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => reload()}
            disabled={loading}
            icon={<RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} strokeWidth={2.6} />}
          >
            Refresh
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value as StatusFilter)}
          aria-label="Filter bookings by status"
          className="w-full py-2.5 text-sm sm:w-56"
        >
          <option value="ALL">All statuses</option>
          {BOOKING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {BOOKING_STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search HST-2058, name, area…"
            className="py-2.5 pl-10 text-sm"
            aria-label="Search bookings"
          />
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {!items ? (
        loading ? <LoadingBlock label="Loading bookings…" /> : null
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" strokeWidth={2.4} />}
          title="No bookings found"
          hint="Try a different status or search term."
        />
      ) : (
        <>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
            {items.length} {items.length === 1 ? "booking" : "bookings"}
            {loading && " · updating…"}
          </p>
          <Card className={cn("overflow-hidden transition-opacity", loading && "opacity-60")}>
            <div className="max-h-[70vh] overflow-auto">
              <table className="nb-table w-full min-w-[1080px] border-collapse">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Customer</th>
                    <th>Worker</th>
                    <th>Area</th>
                    <th>Visit</th>
                    <th>Price</th>
                    <th>Status</th>
                    <th>Payment</th>
                    <th>Created</th>
                    <th aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((b) => (
                    <tr key={b.id} className="cursor-pointer" onClick={() => setDetailId(b.id)}>
                      <td className="whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setDetailId(b.id);
                          }}
                          className="font-display text-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40"
                        >
                          {b.reference}
                        </button>
                        <p className="text-xs text-muted">{b.id}</p>
                      </td>
                      <td>
                        <p className="font-bold">{b.customerName}</p>
                        <p className="text-xs text-muted">{formatPhone(b.customerPhone)}</p>
                      </td>
                      <td>
                        <p className="font-medium">{b.workerName}</p>
                        <p className="text-xs text-muted">{b.workerTradeName}</p>
                      </td>
                      <td>{b.area}</td>
                      <td className="whitespace-nowrap">
                        <p className="font-medium">{formatVisitDate(b.scheduledDate)}</p>
                        <p className="text-xs text-muted">{formatTimeLabel(b.scheduledTime)}</p>
                      </td>
                      <td className="whitespace-nowrap font-bold">
                        {b.agreedPrice != null
                          ? formatNaira(b.agreedPrice)
                          : b.customerBudget != null
                            ? `Budget ${formatNaira(b.customerBudget)}`
                            : "—"}
                      </td>
                      <td>
                        <Badge tone={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
                      </td>
                      <td className="whitespace-nowrap">
                        {b.paymentReference ? (
                          <>
                            <p className="text-xs font-bold">{b.paymentReference}</p>
                            {b.paymentStatus && (
                              <Badge tone={PAYMENT_STATUS_TONE[b.paymentStatus]} className="mt-1">
                                {PAYMENT_STATUS_LABEL[b.paymentStatus]}
                              </Badge>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs text-muted">{timeAgo(b.createdAt)}</td>
                      <td>
                        <ChevronRight className="h-4 w-4 text-muted" strokeWidth={2.6} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title={detail ? `Booking ${detail.reference}` : "Booking"}
        subtitle={
          detail
            ? `${detail.id} · ${detail.workerTradeName} · created ${formatDateTime(detail.createdAt)}`
            : undefined
        }
        size="xl"
        footer={
          <Button variant="secondary" onClick={() => setDetailId(null)}>
            Close
          </Button>
        }
      >
        {detailLoading && <LoadingBlock label="Loading booking…" />}
        {detailError && (
          <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-4 py-3 text-sm font-bold">
            {detailError}
          </div>
        )}
        {detail && <BookingDetail booking={detail} />}
      </Modal>
    </div>
  );
}
