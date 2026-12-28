"use client";

import { useState } from "react";
import { CheckCircle2, Gavel, Inbox, MapPin, Phone, RefreshCw, Scale } from "lucide-react";
import { adminApi, errorMessage } from "@/lib/api";
import { cn, formatDateTime, formatNaira, formatPhone, formatTimeLabel, formatVisitDate, timeAgo } from "@/lib/format";
import {
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  DISPUTE_OUTCOME_LABEL,
  DISPUTE_OUTCOME_TONE,
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_TONE,
} from "@/lib/labels";
import type { AdminBooking, BookingStatus, DisputeOutcome, PaymentStatus } from "@/lib/types";
import { useAdminQuery } from "@/lib/use-admin-query";
import { useAdminStats } from "@/components/providers/admin-stats-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/form";
import { EmptyState, ErrorBanner, PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/spinner";

type Tab = "open" | "resolved" | "all";

const TABS: { key: Tab; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "resolved", label: "Resolved" },
  { key: "all", label: "All" },
];

const RESTORABLE: BookingStatus[] = ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "PAID", "RATED"];

function restoreTarget(booking: AdminBooking): BookingStatus {
  const before = booking.statusBeforeDispute;
  return before && RESTORABLE.includes(before) ? before : "ACCEPTED";
}

function TimelineRow({ label, at }: { label: string; at: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="flex items-center gap-2 font-bold">
        <span className="h-2 w-2 shrink-0 rounded-full bg-ink" />
        {label}
      </span>
      <span className="text-muted">{formatDateTime(at)}</span>
    </li>
  );
}

function MoneyCell({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="rounded-xl border-2 border-ink bg-paper px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</p>
      <p className={cn("mt-0.5", bold ? "font-display text-base" : "text-sm font-bold")}>{value}</p>
    </div>
  );
}

function DisputeCard({ dispute, onResolved }: { dispute: AdminBooking; onResolved: () => Promise<void> }) {
  const { toast } = useToast();
  const [outcome, setOutcome] = useState<DisputeOutcome | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const open = dispute.status === "DISPUTED" && !dispute.resolvedAt;
  const target = restoreTarget(dispute);
  const targetLabel = BOOKING_STATUS_LABEL[target];

  const options: { value: DisputeOutcome; title: string; desc: string }[] = [
    {
      value: "CUSTOMER",
      title: "Favour customer",
      desc: "Cancel the booking. Refunds are handled manually outside Hustla — record what you agreed in the note.",
    },
    {
      value: "WORKER",
      title: "Favour worker",
      desc: `Restore the booking to "${targetLabel}" so the job can carry on.`,
    },
    {
      value: "DISMISSED",
      title: "Dismiss",
      desc: `No action — restore the booking to "${targetLabel}".`,
    },
  ];

  const timeline = [
    { label: "Requested", at: dispute.createdAt },
    { label: "Accepted", at: dispute.acceptedAt },
    { label: "Started", at: dispute.startedAt },
    { label: "Completed", at: dispute.completedAt },
    { label: "Paid", at: dispute.paidAt },
    { label: "Rated", at: dispute.ratedAt },
    { label: "Declined", at: dispute.declinedAt },
    { label: "Cancelled", at: dispute.cancelledAt },
    { label: "Disputed", at: dispute.disputedAt },
    { label: "Resolved", at: dispute.resolvedAt },
  ].filter((event): event is { label: string; at: string } => !!event.at);

  async function resolve() {
    if (saving) return;
    if (!outcome) {
      setError("Choose an outcome first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await adminApi.resolveDispute(dispute.id, outcome, note.trim());
      const message =
        updated.status === "CANCELLED"
          ? `Resolved — ${dispute.reference} cancelled. Remember to refund the customer manually.`
          : `Resolved — ${dispute.reference} restored to ${BOOKING_STATUS_LABEL[updated.status]}.`;
      toast(message, "success");
      await onResolved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-ink px-5 py-3 text-paper">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-base tracking-wide">{dispute.reference}</h3>
          <span className="text-xs font-medium text-paper/60">{dispute.id}</span>
          <Badge tone={BOOKING_STATUS_TONE[dispute.status]}>{BOOKING_STATUS_LABEL[dispute.status]}</Badge>
          {dispute.statusBeforeDispute && (
            <Badge tone="neutral">Was {BOOKING_STATUS_LABEL[dispute.statusBeforeDispute]}</Badge>
          )}
          {dispute.disputeOutcome && (
            <Badge tone={DISPUTE_OUTCOME_TONE[dispute.disputeOutcome]}>
              {DISPUTE_OUTCOME_LABEL[dispute.disputeOutcome]}
            </Badge>
          )}
        </div>
        <p className="text-xs font-bold text-sun">
          Reported {timeAgo(dispute.disputedAt)}
          {open ? "" : dispute.resolvedAt ? ` · resolved ${timeAgo(dispute.resolvedAt)}` : ""}
        </p>
      </div>

      <div className="grid gap-5 p-5 lg:grid-cols-2">
        {/* Left: the booking */}
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Customer</p>
              <p className="mt-0.5 font-bold">{dispute.customerName}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                <Phone className="h-3.5 w-3.5" /> {formatPhone(dispute.customerPhone)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Worker</p>
              <p className="mt-0.5 font-bold">{dispute.workerName}</p>
              <p className="mt-0.5 text-sm text-muted">
                {dispute.workerTradeName} · {dispute.workerId}
              </p>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Visit</p>
            <p className="mt-0.5 text-sm font-bold">
              {formatVisitDate(dispute.scheduledDate)} at {formatTimeLabel(dispute.scheduledTime)}
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {dispute.address}
                <span className="block text-xs">Area: {dispute.area}</span>
              </span>
            </p>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Job description</p>
            <p className="mt-1 rounded-xl border-2 border-ink bg-card px-3 py-2 text-sm leading-relaxed">
              {dispute.description}
            </p>
          </div>

          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">Timeline</p>
            <ul className="space-y-1.5 rounded-xl border-2 border-ink bg-card px-3 py-2.5 text-xs">
              {timeline.map((event) => (
                <TimelineRow key={event.label} label={event.label} at={event.at} />
              ))}
            </ul>
          </div>
        </div>

        {/* Right: why it was reported + money */}
        <div className="space-y-4">
          <div className="rounded-xl border-2 border-ink bg-sun px-4 py-3 shadow-nb-sm">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink/70">Dispute reason</p>
            <p className="mt-1 text-sm font-bold leading-relaxed">{dispute.disputeReason ?? "No reason recorded."}</p>
          </div>

          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">Money</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MoneyCell label="Budget" value={formatNaira(dispute.customerBudget)} />
              <MoneyCell label="Agreed price" value={formatNaira(dispute.agreedPrice)} bold />
              <MoneyCell label="Commission (10%)" value={formatNaira(dispute.commission)} />
              <MoneyCell label="Worker payout" value={formatNaira(dispute.workerPayout)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Payment</span>
            {dispute.paymentReference ? (
              <>
                <span className="font-bold">{dispute.paymentReference}</span>
                {dispute.paymentStatus && (
                  <Badge tone={PAYMENT_STATUS_TONE[dispute.paymentStatus as PaymentStatus]}>
                    {PAYMENT_STATUS_LABEL[dispute.paymentStatus as PaymentStatus]}
                  </Badge>
                )}
              </>
            ) : (
              <span className="text-muted">No payment started</span>
            )}
          </div>

          {!open && dispute.resolvedAt && (
            <div className="rounded-xl border-2 border-ink bg-card px-4 py-3 shadow-nb-sm">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4" strokeWidth={2.6} />
                <p className="text-sm font-bold">Resolved {timeAgo(dispute.resolvedAt)}</p>
                {dispute.disputeOutcome && (
                  <Badge tone={DISPUTE_OUTCOME_TONE[dispute.disputeOutcome]}>
                    {DISPUTE_OUTCOME_LABEL[dispute.disputeOutcome]}
                  </Badge>
                )}
                <span className="text-xs text-muted">{formatDateTime(dispute.resolvedAt)}</span>
              </div>
              {dispute.disputeNote ? (
                <p className="mt-2 text-sm">
                  <span className="font-bold">Note: </span>
                  {dispute.disputeNote}
                </p>
              ) : (
                <p className="mt-2 text-xs text-muted">No note was left.</p>
              )}
              {dispute.status === "CANCELLED" && dispute.cancelReason && (
                <p className="mt-1 text-xs text-muted">Cancel reason: {dispute.cancelReason}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Resolution form */}
      {open && (
        <div className="border-t-2 border-ink bg-card px-5 py-5">
          <h4 className="font-display text-base">Decide the outcome</h4>
          <p className="mt-1 text-xs text-muted">
            Favour the customer to cancel the booking (refund manually), or favour the worker / dismiss to put the booking
            back to how it was.
          </p>
          <div
            role="radiogroup"
            aria-label={`Outcome for ${dispute.reference}`}
            className="mt-3 grid gap-2 md:grid-cols-3"
          >
            {options.map((option) => {
              const selected = outcome === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setOutcome(option.value);
                    if (error) setError(null);
                  }}
                  className={cn(
                    "rounded-xl border-2 border-ink px-3 py-3 text-left transition-[box-shadow,transform,background-color] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40",
                    selected ? "bg-zest shadow-nb" : "bg-paper shadow-nb-sm hover:bg-paper/60"
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-bold">
                    <span
                      className={cn(
                        "grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 border-ink",
                        selected ? "bg-ink" : "bg-card"
                      )}
                    >
                      {selected && <span className="h-1.5 w-1.5 rounded-full bg-zest" />}
                    </span>
                    {option.title}
                  </span>
                  <span className="mt-1.5 block pl-6 text-xs leading-snug text-ink/70">{option.desc}</span>
                </button>
              );
            })}
          </div>

          <Field
            label="Decision note"
            htmlFor={`dispute-note-${dispute.id}`}
            hint="Optional. Saved with the booking so there is a record of why you decided this way."
            className="mt-4"
          >
            <Textarea
              id={`dispute-note-${dispute.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="min-h-[80px]"
              placeholder="What did you check, and what happens next?"
              maxLength={1000}
            />
          </Field>

          {error && (
            <p role="alert" className="mt-2 rounded-lg border-2 border-ink bg-danger-soft px-3 py-2 text-sm font-bold">
              {error}
            </p>
          )}

          <div className="mt-4 flex justify-end">
            <Button variant="dark" loading={saving} onClick={resolve} icon={<Gavel className="h-4 w-4" strokeWidth={2.4} />}>
              Resolve dispute
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function DisputesPage() {
  const { stats, refresh: refreshStats } = useAdminStats();
  const [tab, setTab] = useState<Tab>("open");

  const { data, loading, error, reload } = useAdminQuery<{ disputes: AdminBooking[] }>(
    `disputes:${tab}`,
    () => adminApi.disputes(tab)
  );
  const items = data?.disputes ?? null;

  async function handleResolved() {
    refreshStats();
    await reload();
  }

  return (
    <div>
      <PageHeader
        title="Disputes"
        description="Bookings reported by a customer or worker. Pick an outcome, leave a note, and both sides see the booking move on."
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

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Filter disputes">
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border-2 border-ink px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40",
                active ? "bg-ink text-paper shadow-nb-sm" : "bg-card hover:bg-paper"
              )}
            >
              {item.label}
              {item.key === "open" && stats != null && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full border-2 border-ink bg-danger px-1.5 py-0.5 text-[10px] leading-none text-white">
                  {stats.openDisputes}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && <ErrorBanner message={error} />}

      {!items ? (
        loading ? <LoadingBlock label="Loading disputes…" /> : null
      ) : items.length === 0 ? (
        tab === "open" ? (
          <EmptyState
            icon={<Scale className="h-5 w-5" strokeWidth={2.4} />}
            title="No open disputes"
            hint="When a customer or worker reports a problem with a booking, it lands here for a decision."
          />
        ) : (
          <EmptyState
            icon={<Inbox className="h-5 w-5" strokeWidth={2.4} />}
            title="Nothing here yet"
            hint="No disputes match this filter."
          />
        )
      ) : (
        <div className={cn("space-y-5 transition-opacity", loading && "opacity-60")}>
          {items.map((dispute) => (
            <DisputeCard key={`${dispute.id}-${dispute.resolvedAt ?? "open"}`} dispute={dispute} onResolved={handleResolved} />
          ))}
        </div>
      )}
    </div>
  );
}
