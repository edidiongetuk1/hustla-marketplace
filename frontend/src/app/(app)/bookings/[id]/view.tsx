"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Flag,
  MapPin,
  Phone,
  Play,
  ShieldCheck,
  Star,
  XCircle,
} from "lucide-react";
import { useToast } from "@/components/providers/toast-provider";
import { JobMap } from "@/components/map/job-map-loader";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { StarRatingInput, Stars } from "@/components/ui/stars";
import { StatusChip } from "@/components/ui/status-chip";
import { TopBar } from "@/components/ui/top-bar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { api, errorMessage } from "@/lib/api";
import { findArea } from "@/lib/areas";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import {
  cn,
  formatCrewDate,
  formatDateTime,
  formatNaira,
  formatPhone,
  formatTimeLabel,
} from "@/lib/format";
import { AVATAR_COLORS } from "@/lib/trades";
import type { Booking, PaymentProviderOption, Review } from "@/lib/types";

const COMMISSION_RATE = 0.1;

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very good",
  5: "Excellent",
};

const CAN_DISPUTE = ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "PAID", "RATED"];

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function heroCopy(b: Booking): { title: string; body: string; bg: string } {
  const worker = b.viewerRole === "WORKER";
  const otherFirst = (worker ? b.customerName : b.workerName).split(" ")[0];
  switch (b.status) {
    case "REQUESTED":
      return worker
        ? {
            title: "New request",
            body: `${otherFirst} wants to book you. Respond quickly — customers usually go with the first worker who replies.`,
            bg: "bg-sun",
          }
        : {
            title: "Request sent",
            body: `Waiting for ${otherFirst} to accept or suggest a price. We'll let you know when they respond.`,
            bg: "bg-sun",
          };
    case "ACCEPTED":
      return {
        title: "Booking accepted",
        body: worker
          ? `Price agreed at ${formatNaira(b.agreedPrice)}. Call ${otherFirst} to confirm you're coming, then start the job when you arrive.`
          : `${otherFirst} accepted your booking for ${formatNaira(b.agreedPrice)}. They'll arrive as scheduled.`,
        bg: "bg-[#7dd3fc]",
      };
    case "IN_PROGRESS":
      return {
        title: "Job in progress",
        body: worker
          ? "Mark the job complete when you're done. The customer pays online right after."
          : `${otherFirst} is working on your job. You can pay as soon as it's marked complete.`,
        bg: "bg-blush",
      };
    case "COMPLETED":
      return worker
        ? {
            title: "Waiting for payment",
            body: `${otherFirst} has been asked to pay ${formatNaira(b.agreedPrice)}. Your payout is shown below.`,
            bg: "bg-zest",
          }
        : {
            title: "Job complete — time to pay",
            body: `${otherFirst} marked the job as complete. Pay securely to finish up.`,
            bg: "bg-zest",
          };
    case "PAID":
      return {
        title: "Payment received",
        body: worker
          ? `The customer has paid. Hustla will settle your payout of ${formatNaira(b.workerPayout)}.`
          : `Thanks! Your payment is confirmed. Rate ${otherFirst} to help other customers choose.`,
        bg: "bg-zest",
      };
    case "RATED":
      return {
        title: "All done",
        body: "This job is complete, paid and rated. Thanks for using Hustla.",
        bg: "bg-ink text-paper",
      };
    case "DECLINED":
      return {
        title: "Request declined",
        body: b.declineReason
          ? `Reason: "${b.declineReason}"`
          : worker
            ? "You declined this request."
            : `${otherFirst} couldn't take this job. Try another verified worker near you.`,
        bg: "bg-line",
      };
    case "CANCELLED":
      return {
        title: "Booking cancelled",
        body: b.cancelReason
          ? `Reason: "${b.cancelReason}"`
          : worker
            ? "The customer cancelled this booking."
            : "You cancelled this booking.",
        bg: "bg-line",
      };
    case "DISPUTED":
      return {
        title: "Report under review",
        body: "Our team is looking into this booking. We'll contact both sides and follow up by SMS.",
        bg: "bg-danger text-white",
      };
  }
}

interface TimelineStep {
  label: string;
  at: string | null;
}

function buildTimeline(b: Booking): TimelineStep[] {
  const steps: TimelineStep[] = [{ label: "Request sent", at: b.createdAt }];
  if (b.status === "DECLINED") {
    steps.push({ label: "Declined by worker", at: b.declinedAt });
    return steps;
  }
  if (b.status === "CANCELLED") {
    if (b.acceptedAt) steps.push({ label: "Accepted & priced", at: b.acceptedAt });
    steps.push({ label: "Cancelled by customer", at: b.cancelledAt });
    return steps;
  }
  steps.push({ label: "Accepted & priced", at: b.acceptedAt });
  steps.push({ label: "Job started", at: b.startedAt });
  steps.push({ label: "Job completed", at: b.completedAt });
  if (b.status === "DISPUTED") {
    steps.push({ label: "Reported for review", at: b.disputedAt });
    return steps;
  }
  steps.push({ label: "Paid", at: b.paidAt });
  steps.push({ label: "Rated", at: b.ratedAt });
  return steps;
}

function ReviewBlock({ title, review }: { title: string; review: Review }) {
  return (
    <div className="rounded-xl border-2 border-ink bg-paper p-3.5 shadow-nb-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">{title}</span>
        <Stars value={review.rating} size="sm" />
      </div>
      {review.comment && <p className="mt-2 text-sm leading-relaxed text-ink/80">{review.comment}</p>}
      <p className="mt-2 text-[11px] font-semibold text-muted">{formatDateTime(review.createdAt)}</p>
    </div>
  );
}

function DetailRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 border-ink bg-paper">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</div>
        <div className="text-sm font-semibold leading-snug">{value}</div>
      </div>
    </div>
  );
}

export function BookingDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [busy, setBusy] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);

  const [payOpen, setPayOpen] = useState(false);
  const [payOptions, setPayOptions] = useState<PaymentProviderOption[]>([]);
  const [payError, setPayError] = useState<string | null>(null);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [acceptPrice, setAcceptPrice] = useState("");
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");

  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState("");

  const load = useCallback(() => {
    api.bookings
      .get(id)
      .then((res) => {
        setBooking(res);
        setLoadError(null);
      })
      .catch((err) => setLoadError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load, attempt]);

  // Background refresh: the other participant's actions (accept, start, complete, pay) show up
  // within seconds without the user reloading the page. Transient failures keep the last good view.
  const refresh = useCallback(() => {
    api.bookings
      .get(id)
      .then((res) => {
        setBooking(res);
        setLoadError(null);
        if (res.status !== "COMPLETED") setPayOpen(false);
      })
      .catch(() => {});
  }, [id]);
  useAutoRefresh(refresh);

  const retry = () => {
    setLoading(true);
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  if (loading) {
    return (
      <div>
        <TopBar title="Booking" backHref="/bookings" />
        <div className="space-y-4 px-4 pt-4 xl:px-8">
          <div className="h-36 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
          <div className="h-28 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
          <div className="h-56 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
        </div>
      </div>
    );
  }

  if (loadError || !booking) {
    return (
      <div>
        <TopBar title="Booking" backHref="/bookings" />
        <div className="px-4 pt-6 xl:px-8">
          <EmptyState
            icon={<AlertCircle className="h-6 w-6" strokeWidth={2.5} />}
            title="Booking not found"
            description={loadError ?? "We couldn't find this booking. It may have been removed."}
            action={
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button onClick={retry}>Try again</Button>
                <Link href="/bookings">
                  <Button variant="secondary">All bookings</Button>
                </Link>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const isWorkerView = booking.viewerRole === "WORKER";
  const otherFirst = booking.counterpartyName.split(" ")[0];
  const hero = heroCopy(booking);
  const canReview = (booking.status === "PAID" || booking.status === "RATED") && !booking.myReview && !!booking.paidAt;
  const canDispute = CAN_DISPUTE.includes(booking.status);
  const canCancel = !isWorkerView && (booking.status === "REQUESTED" || booking.status === "ACCEPTED");
  const steps = buildTimeline(booking);

  const jobDestination = (() => {
    if (booking.lat != null && booking.lng != null) {
      return { lat: booking.lat, lng: booking.lng, label: booking.area, exact: true };
    }
    const areaEntry = findArea(booking.area);
    return areaEntry ? { lat: areaEntry.lat, lng: areaEntry.lng, label: areaEntry.name, exact: false } : null;
  })();

  const acceptDigits = acceptPrice.replace(/[^\d]/g, "");
  const acceptNumber = acceptDigits === "" ? NaN : Number(acceptDigits);
  const acceptValid = Number.isFinite(acceptNumber) && acceptNumber >= 500;
  const acceptFee = acceptValid ? Math.round(acceptNumber * COMMISSION_RATE) : null;

  const closeSheet = () => {
    if (busy) return;
    setPayOpen(false);
    setPayError(null);
    setAcceptOpen(false);
    setDeclineOpen(false);
    setCancelOpen(false);
    setDisputeOpen(false);
    setSheetError(null);
  };

  const handleAccept = async () => {
    if (!acceptValid) {
      setSheetError("Enter a final price of at least ₦500.");
      return;
    }
    setBusy("accept");
    setSheetError(null);
    try {
      const next = await api.bookings.accept(booking.id, { price: acceptNumber });
      setBooking(next);
      setAcceptOpen(false);
      toast(`Booking accepted at ${formatNaira(acceptNumber)}.`, "success");
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleDecline = async () => {
    setBusy("decline");
    setSheetError(null);
    try {
      const next = await api.bookings.decline(booking.id, declineReason.trim() || undefined);
      setBooking(next);
      setDeclineOpen(false);
      toast("Request declined.", "info");
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async () => {
    setBusy("cancel");
    setSheetError(null);
    try {
      const next = await api.bookings.cancel(booking.id, cancelReason.trim() || undefined);
      setBooking(next);
      setCancelOpen(false);
      toast("Booking cancelled.", "info");
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleDispute = async () => {
    if (disputeReason.trim().length < 5) {
      setSheetError("Tell us what went wrong (at least 5 characters).");
      return;
    }
    setBusy("dispute");
    setSheetError(null);
    try {
      const next = await api.bookings.dispute(booking.id, disputeReason.trim());
      setBooking(next);
      setDisputeOpen(false);
      setDisputeReason("");
      toast("Report submitted. Our team will review this booking.", "info");
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const runSimple = async (key: string, fn: () => Promise<Booking>, successMsg: string) => {
    setBusy(key);
    try {
      const next = await fn();
      setBooking(next);
      toast(successMsg, "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const startPayment = async (providerId?: string, fromSheet = false) => {
    setBusy("pay");
    setPayError(null);
    try {
      const res = await api.payments.initiate(booking.id, providerId);
      if (res.mock) {
        const params = new URLSearchParams({
          booking: booking.id,
          amount: String(booking.agreedPrice ?? ""),
          worker: booking.workerName,
        });
        router.push(`${res.authorizationUrl}?${params.toString()}`);
      } else {
        window.location.assign(res.authorizationUrl);
      }
    } catch (err) {
      const message = errorMessage(err);
      if (fromSheet) setPayError(message);
      else toast(message, "error");
      setBusy(null);
    }
  };

  // Several payment providers enabled → ask the customer which one to use; a single provider
  // (or mock) goes straight to checkout as before.
  const handlePay = async () => {
    setBusy("pay");
    setPayError(null);
    try {
      const options = await api.payments.providers();
      if (options.length > 1) {
        setPayOptions(options);
        setPayOpen(true);
        setBusy(null);
        return;
      }
      await startPayment(options[0]?.id);
    } catch (err) {
      toast(errorMessage(err), "error");
      setBusy(null);
    }
  };

  const handleRate = async () => {
    if (ratingValue < 1) {
      setRateError("Tap a star to choose a rating first.");
      return;
    }
    setBusy("rate");
    setRateError(null);
    try {
      const next = await api.bookings.rate(booking.id, {
        rating: ratingValue,
        comment: ratingComment.trim(),
      });
      setBooking(next);
      setRatingValue(0);
      setRatingComment("");
      toast("Thanks for your rating!", "success");
    } catch (err) {
      setRateError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const hasHeroActions =
    (isWorkerView && (booking.status === "REQUESTED" || booking.status === "ACCEPTED" || booking.status === "IN_PROGRESS")) ||
    (!isWorkerView && (booking.status === "COMPLETED" || canCancel));

  return (
    <div>
      <TopBar title="Booking" subtitle={`${booking.counterpartyName} · ${booking.reference}`} backHref="/bookings" />

      <div className="px-4 pt-4 xl:px-8">
        <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start xl:gap-6">
          <div className="space-y-4">
        {/* STATUS HERO */}
        <Card className="overflow-hidden p-0">
          <div className={cn("p-4", hero.bg)}>
            <div className="flex items-start justify-between gap-3">
              <h1 className="font-display text-xl uppercase leading-tight tracking-tight">{hero.title}</h1>
              <StatusChip status={booking.status} className="shrink-0" />
            </div>
            <p className="mt-1.5 text-sm font-medium leading-relaxed opacity-80">{hero.body}</p>
          </div>

          {hasHeroActions && (
            <div className="space-y-2.5 p-4">
              {isWorkerView && booking.status === "REQUESTED" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    variant="secondary"
                    size="lg"
                    icon={<XCircle className="h-5 w-5" strokeWidth={2.4} />}
                    onClick={() => {
                      setSheetError(null);
                      setDeclineReason("");
                      setDeclineOpen(true);
                    }}
                  >
                    Decline
                  </Button>
                  <Button
                    size="lg"
                    icon={<Check className="h-5 w-5" strokeWidth={3} />}
                    onClick={() => {
                      setSheetError(null);
                      setAcceptPrice(booking.customerBudget != null ? String(booking.customerBudget) : "");
                      setAcceptOpen(true);
                    }}
                  >
                    Accept
                  </Button>
                </div>
              )}

              {isWorkerView && booking.status === "ACCEPTED" && (
                <Button
                  size="lg"
                  fullWidth
                  loading={busy === "start"}
                  icon={<Play className="h-5 w-5" strokeWidth={2.6} />}
                  onClick={() => runSimple("start", () => api.bookings.start(booking.id), "Job started. Good luck!")}
                >
                  Start job
                </Button>
              )}

              {isWorkerView && booking.status === "IN_PROGRESS" && (
                <>
                  <Button
                    size="lg"
                    fullWidth
                    loading={busy === "complete"}
                    icon={<CheckCircle2 className="h-5 w-5" strokeWidth={2.6} />}
                    onClick={() =>
                      runSimple("complete", () => api.bookings.complete(booking.id), "Job marked complete. The customer has been asked to pay.")
                    }
                  >
                    Mark job complete
                  </Button>
                  <p className="text-center text-xs text-muted">Only mark complete when the work is actually finished.</p>
                </>
              )}

              {!isWorkerView && booking.status === "COMPLETED" && (
                <>
                  <Button
                    size="lg"
                    fullWidth
                    loading={busy === "pay"}
                    icon={<CreditCard className="h-5 w-5" strokeWidth={2.6} />}
                    onClick={handlePay}
                  >
                    Pay {formatNaira(booking.agreedPrice)} now
                  </Button>
                  <p className="flex items-start justify-center gap-1.5 text-center text-xs text-muted">
                    <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
                    Secure checkout. Hustla never sees or stores your card details.
                  </p>
                </>
              )}

              {canCancel && (
                <>
                  <Button
                    variant="secondary"
                    fullWidth
                    icon={<XCircle className="h-4 w-4" strokeWidth={2.4} />}
                    onClick={() => {
                      setSheetError(null);
                      setCancelReason("");
                      setCancelOpen(true);
                    }}
                  >
                    Cancel booking
                  </Button>
                  <p className="text-center text-xs text-muted">Free to cancel before the job starts.</p>
                </>
              )}
            </div>
          )}
        </Card>

        {/* RATE */}
        {canReview && (
          <Card className="p-5">
            <div className="text-center">
              <h2 className="font-display text-lg uppercase tracking-tight">Rate {otherFirst}</h2>
              <p className="mt-1 text-sm text-muted">
                {isWorkerView
                  ? "How was the customer? Your feedback helps other workers decide who to work with."
                  : "How did the job go? Your rating helps other customers choose a worker."}
              </p>
            </div>
            <div className="mt-4">
              <StarRatingInput
                value={ratingValue}
                onChange={(value) => {
                  setRatingValue(value);
                  setRateError(null);
                }}
              />
            </div>
            {ratingValue > 0 && (
              <p className="mt-2 text-center text-xs font-bold uppercase tracking-wide text-muted">
                {RATING_LABELS[ratingValue]}
              </p>
            )}
            <div className="mt-4">
              <Textarea
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder={
                  isWorkerView
                    ? "e.g. Friendly customer, gave clear directions and was ready on time."
                    : "e.g. Arrived on time and fixed the leak in an hour. Highly recommend."
                }
                rows={3}
                maxLength={500}
                aria-label="Review comment"
              />
            </div>
            {rateError && (
              <p role="alert" className="mt-2 text-xs font-bold text-danger">
                {rateError}
              </p>
            )}
            <Button
              size="lg"
              fullWidth
              className="mt-4"
              loading={busy === "rate"}
              icon={<Star className="h-5 w-5" strokeWidth={2.4} />}
              onClick={handleRate}
            >
              Submit rating
            </Button>
          </Card>
        )}

        {/* COUNTERPARTY */}
        {isWorkerView ? (
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <Avatar name={booking.customerName} color={hashColor(booking.customerName)} size="md" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wide text-muted">Customer</div>
                <div className="truncate font-bold leading-tight">{booking.customerName}</div>
              </div>
              {booking.customerPhone ? (
                <a
                  href={`tel:${booking.customerPhone}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border-2 border-ink bg-zest px-3 py-2 text-xs font-bold shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                >
                  <Phone className="h-3.5 w-3.5" strokeWidth={2.6} />
                  Call
                </a>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border-2 border-dashed border-ink/40 px-3 py-2 text-xs font-bold text-muted">
                  <Phone className="h-3.5 w-3.5" strokeWidth={2.4} />
                  Hidden
                </span>
              )}
            </div>

            <div className="mt-3 rounded-xl border-2 border-ink bg-paper p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-muted">
                <MapPin className="h-3.5 w-3.5" strokeWidth={2.6} />
                Job address
              </div>
              {booking.address ? (
                <>
                  <p className="mt-1 text-sm font-semibold leading-snug">{booking.address}</p>
                  <p className="mt-0.5 text-xs text-muted">{booking.area}</p>
                  {booking.customerPhone && (
                    <p className="mt-1.5 text-xs font-semibold">Phone: {formatPhone(booking.customerPhone)}</p>
                  )}
                </>
              ) : (
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  The exact address and phone number are shared after you accept. Area:{" "}
                  <span className="font-semibold text-ink">{booking.area}</span>
                </p>
              )}
            </div>
          </Card>
        ) : (
          <Card className="flex items-center gap-3 p-4">
            <Avatar
              name={booking.workerName}
              color={booking.workerAvatarColor}
              photoUrl={booking.workerPhotoUrl}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate font-bold leading-tight">{booking.workerName}</span>
                <VerifiedBadge size="sm" />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
                <span>{booking.workerTradeName}</span>
                {booking.workerRating != null && (
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3 w-3 fill-sun text-ink" strokeWidth={2.4} />
                    {booking.workerRating.toFixed(1)}
                  </span>
                )}
              </div>
            </div>
            <Link
              href={`/workers/${booking.workerId}`}
              className="shrink-0 rounded-lg border-2 border-ink bg-card px-3 py-2 text-xs font-bold shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              View profile
            </Link>
          </Card>
        )}

        {/* JOB MAP — worker only, once the address has been shared (booking accepted) */}
        {isWorkerView && booking.address && jobDestination && (
          <JobMap
            destination={{ lat: jobDestination.lat, lng: jobDestination.lng, label: jobDestination.label }}
            address={booking.address}
            exact={jobDestination.exact}
          />
        )}

        {/* DETAILS */}
        <Card className="p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">Job details</h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink/80">{booking.description}</p>
          <div className="mt-4 space-y-3 border-t-2 border-dashed border-ink/15 pt-4">
            <DetailRow
              icon={<CalendarDays className="h-4 w-4" strokeWidth={2.5} />}
              label="Schedule"
              value={`${formatCrewDate(booking.scheduledDate)} · ${formatTimeLabel(booking.scheduledTime)}`}
            />
            <DetailRow
              icon={<MapPin className="h-4 w-4" strokeWidth={2.5} />}
              label="Location"
              value={
                isWorkerView
                  ? `${booking.area}${booking.address ? " — exact address above" : " (exact address after acceptance)"}`
                  : (booking.address ?? booking.area)
              }
            />
          </div>
        </Card>
          </div>

          <div className="space-y-4">
        {/* PAYMENT */}
        <Card className="p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">Payment</h2>
          {booking.agreedPrice != null ? (
            <div className="mt-3 space-y-2 text-sm">
              {isWorkerView ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Agreed price</span>
                    <span className="font-bold">{formatNaira(booking.agreedPrice)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Hustla fee (10%)</span>
                    <span className="font-bold text-muted">− {formatNaira(booking.commission)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-ink bg-zest px-3.5 py-3 shadow-nb-sm">
                    <span className="text-xs font-bold uppercase tracking-wide">You receive</span>
                    <span className="font-display text-xl leading-none">{formatNaira(booking.workerPayout)}</span>
                  </div>
                  <p className="pt-1 text-xs text-muted">
                    {booking.paidAt
                      ? "Paid by the customer. Hustla settles your payout to your registered account."
                      : "You receive this after the customer pays on completion."}
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Agreed price</span>
                    <span className="font-bold">{formatNaira(booking.agreedPrice)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-ink bg-paper px-3.5 py-3">
                    <span className="text-xs font-bold uppercase tracking-wide">Total to pay</span>
                    <span className="font-display text-xl leading-none">{formatNaira(booking.agreedPrice)}</span>
                  </div>
                  {booking.paidAt ? (
                    <p className="inline-flex items-center gap-1.5 pt-1 text-xs font-bold text-ink">
                      <CheckCircle2 className="h-4 w-4" strokeWidth={2.6} />
                      Paid {formatDateTime(booking.paidAt)}
                    </p>
                  ) : (
                    <p className="pt-1 text-xs text-muted">
                      One payment, after the job is completed. Card details are handled by our payment provider —
                      Hustla never stores them.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border-2 border-dashed border-ink/30 bg-paper p-3.5 text-sm">
              {booking.customerBudget != null ? (
                <p>
                  <span className="text-muted">Customer&apos;s budget: </span>
                  <span className="font-bold">{formatNaira(booking.customerBudget)}</span>
                </p>
              ) : (
                <p className="text-muted">The customer didn&apos;t set a budget — the worker suggests a final price.</p>
              )}
              <p className="mt-1 text-xs text-muted">The final price is locked in when the worker accepts.</p>
            </div>
          )}

          {booking.paymentReference && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border-2 border-ink/15 bg-paper px-3 py-2 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">Payment ref</span>
              <span className="font-mono font-semibold">{booking.paymentReference}</span>
            </div>
          )}
        </Card>

        {/* TIMELINE */}
        <Card className="p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">Progress</h2>
          <ol className="mt-4">
            {steps.map((step, i) => {
              const done = !!step.at;
              const isLast = i === steps.length - 1;
              return (
                <li key={step.label} className={cn("relative flex gap-3", !isLast && "pb-4")}>
                  {!isLast && (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute left-[11px] top-6 h-[calc(100%-16px)] w-0.5",
                        done ? "bg-ink" : "bg-ink/15"
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      "relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-ink",
                      done ? "bg-zest" : "bg-card"
                    )}
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-ink/20" />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2 pt-0.5">
                    <span className={cn("text-sm font-bold leading-tight", !done && "text-muted")}>{step.label}</span>
                    <span className="shrink-0 text-[11px] font-semibold text-muted">
                      {step.at ? formatDateTime(step.at) : "—"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        {/* DISPUTE REASON */}
        {booking.status === "DISPUTED" && booking.disputeReason && (
          <Card className="border-danger bg-danger-soft p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-danger">
              <Flag className="h-3.5 w-3.5" strokeWidth={2.8} />
              What was reported
            </div>
            <p className="mt-1.5 text-sm font-medium leading-relaxed">{booking.disputeReason}</p>
          </Card>
        )}

        {/* REVIEWS */}
        {(booking.myReview || booking.theirReview) && (
          <Card className="p-5">
            <h2 className="font-display text-lg uppercase tracking-tight">Reviews</h2>
            <div className="mt-3 space-y-3">
              {booking.myReview && <ReviewBlock title="Your review" review={booking.myReview} />}
              {booking.theirReview && (
                <ReviewBlock title={`${otherFirst} rated you`} review={booking.theirReview} />
              )}
            </div>
          </Card>
        )}

        {/* REPORT PROBLEM */}
        {canDispute && (
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            className="text-danger"
            icon={<Flag className="h-4 w-4" strokeWidth={2.4} />}
            onClick={() => {
              setSheetError(null);
              setDisputeReason("");
              setDisputeOpen(true);
            }}
          >
            Report a problem with this booking
          </Button>
        )}

        <p className="pb-2 text-center text-[11px] text-muted">
          Booking ref {booking.reference} · Questions? Contact Hustla support.
        </p>
          </div>
        </div>
      </div>

      {/* PAY SHEET */}
      <Sheet
        open={payOpen && booking.status === "COMPLETED"}
        onClose={closeSheet}
        title="Choose how to pay"
        description={`Pay ${formatNaira(booking.agreedPrice)} securely for this job.`}
      >
        <div className="space-y-2.5">
          {payOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={busy === "pay"}
              onClick={() => startPayment(option.id, true)}
              className="flex w-full items-center gap-3 rounded-xl border-2 border-ink bg-card px-3.5 py-3 text-left shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:opacity-60"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-zest">
                <CreditCard className="h-5 w-5" strokeWidth={2.4} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-base uppercase leading-tight tracking-tight">
                  Pay with {option.label}
                </span>
                <span className="block text-xs text-muted">Continue to {option.label}&apos;s secure checkout.</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0" strokeWidth={2.6} />
            </button>
          ))}
        </div>

        {busy === "pay" && (
          <p className="mt-3 text-center text-xs font-bold text-muted">Opening secure checkout…</p>
        )}

        {payError && (
          <p role="alert" className="mt-3 text-xs font-bold text-danger">
            {payError}
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          <p className="flex items-start justify-center gap-1.5 text-center text-xs text-muted">
            <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
            Secure checkout. Hustla never sees or stores your card details.
          </p>
          <Button variant="ghost" fullWidth disabled={busy === "pay"} onClick={closeSheet}>
            Not now
          </Button>
        </div>
      </Sheet>

      {/* ACCEPT SHEET */}
      <Sheet
        open={acceptOpen}
        onClose={closeSheet}
        title="Accept booking"
        description={`${booking.customerName} · ${booking.area}`}
      >
        {booking.customerBudget != null ? (
          <div className="mb-4 flex items-center justify-between rounded-xl border-2 border-ink bg-paper px-3.5 py-3">
            <span className="text-xs font-bold uppercase tracking-wide text-muted">Customer&apos;s budget</span>
            <span className="font-display text-xl leading-none">{formatNaira(booking.customerBudget)}</span>
          </div>
        ) : (
          <p className="mb-4 text-sm text-muted">
            The customer didn&apos;t suggest a budget. Enter your price for this job.
          </p>
        )}

        <Field
          label="Your price for this job"
          htmlFor="accept-price"
          required
          hint="The customer pays this amount. Hustla keeps 10% as a service fee."
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold">₦</span>
            <Input
              id="accept-price"
              value={acceptPrice}
              onChange={(e) => {
                setAcceptPrice(e.target.value.replace(/[^\d]/g, ""));
                setSheetError(null);
              }}
              placeholder="e.g. 8000"
              inputMode="numeric"
              className="pl-8"
              autoFocus
            />
          </div>
        </Field>

        {acceptFee != null && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border-2 border-ink bg-zest px-3.5 py-3 shadow-nb-sm">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide">You receive</div>
              <div className="text-[11px] font-medium opacity-70">
                After Hustla&apos;s 10% fee ({formatNaira(acceptFee)})
              </div>
            </div>
            <div className="font-display text-xl leading-none">{formatNaira(acceptNumber - acceptFee)}</div>
          </div>
        )}

        {sheetError && (
          <p role="alert" className="mt-3 text-xs font-bold text-danger">
            {sheetError}
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          <Button
            size="lg"
            fullWidth
            loading={busy === "accept"}
            icon={<Check className="h-5 w-5" strokeWidth={3} />}
            onClick={handleAccept}
          >
            {acceptValid ? `Accept at ${formatNaira(acceptNumber)}` : "Accept booking"}
          </Button>
          <Button variant="ghost" fullWidth disabled={!!busy} onClick={closeSheet}>
            Not now
          </Button>
        </div>
      </Sheet>

      {/* DECLINE SHEET */}
      <Sheet
        open={declineOpen}
        onClose={closeSheet}
        title="Decline request"
        description={`${booking.customerName} · ${booking.area}`}
      >
        <Field
          label="Reason"
          htmlFor="decline-reason"
          optional
          hint="Shared with the customer. A short reason helps them plan."
        >
          <Textarea
            id="decline-reason"
            value={declineReason}
            onChange={(e) => {
              setDeclineReason(e.target.value);
              setSheetError(null);
            }}
            placeholder="e.g. I'm fully booked on that day."
            rows={3}
            maxLength={200}
          />
        </Field>

        {sheetError && (
          <p role="alert" className="mt-3 text-xs font-bold text-danger">
            {sheetError}
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            loading={busy === "decline"}
            icon={<XCircle className="h-5 w-5" strokeWidth={2.4} />}
            onClick={handleDecline}
          >
            Decline request
          </Button>
          <Button variant="ghost" fullWidth disabled={!!busy} onClick={closeSheet}>
            Keep request
          </Button>
        </div>
      </Sheet>

      {/* CANCEL SHEET */}
      <Sheet
        open={cancelOpen}
        onClose={closeSheet}
        title="Cancel booking"
        description={`Cancel your request to ${otherFirst}? This can't be undone.`}
      >
        <Field
          label="Reason"
          htmlFor="cancel-reason"
          optional
          hint="Shared with the worker so they know not to come."
        >
          <Textarea
            id="cancel-reason"
            value={cancelReason}
            onChange={(e) => {
              setCancelReason(e.target.value);
              setSheetError(null);
            }}
            placeholder="e.g. Plans changed, no longer needed."
            rows={3}
            maxLength={200}
          />
        </Field>

        {sheetError && (
          <p role="alert" className="mt-3 text-xs font-bold text-danger">
            {sheetError}
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            loading={busy === "cancel"}
            onClick={handleCancel}
          >
            Yes, cancel booking
          </Button>
          <Button variant="ghost" fullWidth disabled={!!busy} onClick={closeSheet}>
            Keep booking
          </Button>
        </div>
      </Sheet>

      {/* DISPUTE SHEET */}
      <Sheet
        open={disputeOpen}
        onClose={closeSheet}
        title="Report a problem"
        description="Tell us what went wrong. Our team will review the booking and contact both sides."
      >
        <Field label="What happened?" htmlFor="dispute-reason" required>
          <Textarea
            id="dispute-reason"
            value={disputeReason}
            onChange={(e) => {
              setDisputeReason(e.target.value);
              setSheetError(null);
            }}
            placeholder="e.g. The worker didn't show up and stopped answering calls."
            rows={4}
            maxLength={1000}
            autoFocus
          />
        </Field>

        {sheetError && (
          <p role="alert" className="mt-3 text-xs font-bold text-danger">
            {sheetError}
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          <Button
            variant="danger"
            size="lg"
            fullWidth
            loading={busy === "dispute"}
            icon={<Flag className="h-5 w-5" strokeWidth={2.4} />}
            onClick={handleDispute}
          >
            Submit report
          </Button>
          <Button variant="ghost" fullWidth disabled={!!busy} onClick={closeSheet}>
            Never mind
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
