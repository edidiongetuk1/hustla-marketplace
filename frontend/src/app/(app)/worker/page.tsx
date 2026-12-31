"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  CalendarDays,
  ChevronRight,
  Clock,
  Landmark,
  MapPin,
  ShieldAlert,
  Star,
} from "lucide-react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { VerificationForm } from "@/components/worker/verification-form";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Sheet } from "@/components/ui/sheet";
import { StatusChip } from "@/components/ui/status-chip";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { api, DEMO_TOOLS, errorMessage } from "@/lib/api";
import {
  cn,
  formatCrewDate,
  formatNaira,
  formatTimeLabel,
  timeAgo,
} from "@/lib/format";
import { AVATAR_COLORS } from "@/lib/trades";
import { useAutoRefresh } from "@/lib/use-auto-refresh";
import type { Booking, BookingStatus, WorkerMe } from "@/lib/types";

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function jobHint(status: BookingStatus): string {
  switch (status) {
    case "ACCEPTED":
      return "Start job →";
    case "IN_PROGRESS":
      return "Complete job →";
    case "COMPLETED":
      return "Awaiting payment";
    default:
      return "View →";
  }
}

function RequestCard({ booking }: { booking: Booking }) {
  return (
    <Link
      href={`/bookings/${booking.id}`}
      className="block rounded-2xl border-2 border-ink bg-card p-4 shadow-nb transition-transform hover:-translate-y-0.5 active:translate-y-0"
    >
      <div className="flex items-center gap-2.5">
        <Avatar name={booking.customerName} color={hashColor(booking.customerName)} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold leading-tight">{booking.customerName}</div>
          <div className="text-xs font-semibold text-muted">{timeAgo(booking.createdAt)}</div>
        </div>
        <StatusChip status={booking.status} className="shrink-0" />
      </div>

      <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-ink/80">{booking.description}</p>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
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
        <span className="text-sm font-bold">
          {booking.customerBudget != null ? (
            <>Budget {formatNaira(booking.customerBudget)}</>
          ) : (
            <span className="text-muted">Open budget</span>
          )}
        </span>
        <span className="text-xs font-bold underline decoration-2 underline-offset-2">Review &amp; respond →</span>
      </div>
    </Link>
  );
}

function JobCard({ booking }: { booking: Booking }) {
  return (
    <Link
      href={`/bookings/${booking.id}`}
      className="block rounded-2xl border-2 border-ink bg-card p-4 shadow-nb transition-transform hover:-translate-y-0.5 active:translate-y-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-bold leading-tight">{booking.customerName}</div>
          <div className="mt-0.5 text-xs font-semibold text-muted">
            {formatCrewDate(booking.scheduledDate)} · {formatTimeLabel(booking.scheduledTime)} · {booking.area}
          </div>
        </div>
        <StatusChip status={booking.status} className="shrink-0" />
      </div>

      <p className="mt-2 line-clamp-1 text-sm text-ink/70">{booking.description}</p>

      <div className="mt-3 flex items-center justify-between border-t-2 border-dashed border-ink/10 pt-3">
        <div>
          <div className="text-sm font-bold">
            {formatNaira(booking.workerPayout)} <span className="font-semibold text-muted">payout</span>
          </div>
          <div className="text-[11px] text-muted">Agreed price {formatNaira(booking.agreedPrice)}</div>
        </div>
        <span className="text-xs font-bold underline decoration-2 underline-offset-2">{jobHint(booking.status)}</span>
      </div>
    </Link>
  );
}

export default function WorkerDashboardPage() {
  const { user, workerProfile, setWorkerProfile } = useAuth();
  const { toast } = useToast();

  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [togglingAvail, setTogglingAvail] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);

  const loadBookings = useCallback((silent = false) => {
    api.bookings
      .list()
      .then((res) => {
        setBookings(res);
        setBookingsError(null);
      })
      .catch((err) => {
        if (!silent) setBookingsError(errorMessage(err));
      });
  }, []);

  useEffect(() => {
    loadBookings();
    api.workers
      .me()
      .then((profile) => setWorkerProfile(profile))
      .catch(() => {});
  }, [loadBookings, setWorkerProfile]);

  // Background refresh so new requests, payments and verification decisions show up without a reload.
  const refresh = useCallback(() => {
    loadBookings(true);
    api.workers
      .me()
      .then((profile) => setWorkerProfile(profile))
      .catch(() => {});
  }, [loadBookings, setWorkerProfile]);
  useAutoRefresh(refresh);

  if (!user || !workerProfile) {
    return (
      <div>
        <header className="flex items-center justify-between px-4 pb-4 pt-[calc(env(safe-area-inset-top)+1rem)]">
          <Logo href={null} />
        </header>
        <div className="space-y-4 px-4">
          <div className="h-32 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
          <div className="h-24 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
          <div className="h-40 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
        </div>
      </div>
    );
  }

  const firstName = user.name.split(" ")[0];
  const stats = workerProfile.stats;
  const requests = (bookings ?? []).filter((b) => b.status === "REQUESTED");
  const activeJobs = (bookings ?? []).filter(
    (b) => b.status === "ACCEPTED" || b.status === "IN_PROGRESS" || b.status === "COMPLETED"
  );

  const handleToggleAvailability = async () => {
    if (togglingAvail) return;
    const next = !workerProfile.available;
    setTogglingAvail(true);
    try {
      const updated = await api.workers.setAvailability(next);
      setWorkerProfile(updated);
      toast(next ? "You're visible to customers again." : "You're now hidden from search.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setTogglingAvail(false);
    }
  };

  const handleDemoApprove = async () => {
    setDemoBusy(true);
    try {
      const updated = await api.workers.demoApprove();
      setWorkerProfile(updated);
      toast("You're verified! Customers can now find you.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDemoBusy(false);
    }
  };

  const handleVerified = (profile: WorkerMe) => {
    setWorkerProfile(profile);
    setVerifyOpen(false);
    toast("ID submitted. We'll review it shortly.", "success");
  };

  return (
    <div>
      <header className="flex items-center justify-between px-4 pb-4 pt-[calc(env(safe-area-inset-top)+1rem)] xl:px-8 xl:pt-6">
        <Logo href={null} className="xl:hidden" />
        <div className="flex items-center gap-2">
          <Link
            href="/worker/profile"
            className="rounded-lg border-2 border-ink bg-card px-3 py-1.5 text-xs font-bold shadow-nb-xs transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
          >
            Edit profile
          </Link>
          <Link href="/account" aria-label="Your account">
            <Avatar
              name={user.name}
              color={workerProfile.avatarColor}
              photoUrl={workerProfile.photoUrl}
              size="sm"
            />
          </Link>
        </div>
      </header>

      <main className="px-4 xl:px-8">
        <p className="text-sm font-bold text-muted">Hi {firstName}</p>
        <h1 className="mt-1 font-display text-3xl uppercase leading-[1.02] tracking-tight">
          Your{" "}
          <span className="relative inline-block">
            hustle
            <span className="absolute inset-x-[-3px] bottom-0.5 z-[-1] h-[42%] -rotate-1 bg-zest" />
          </span>
        </h1>

        <div className="mt-5 flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)] xl:items-start xl:gap-6">
          <div className="space-y-4">
          {/* AVAILABILITY */}
          <Card className={cn("flex items-center gap-3 p-4", !workerProfile.available && "bg-line/50")}>
            <span
              aria-hidden
              className={cn(
                "h-3 w-3 shrink-0 rounded-full border-2 border-ink",
                workerProfile.available ? "bg-zest" : "bg-card"
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="font-bold leading-tight">
                {workerProfile.available ? "You're available for jobs" : "You're not available"}
              </div>
              <div className="mt-0.5 text-xs text-muted">
                {workerProfile.available
                  ? "Customers can find and book you in search."
                  : "You're hidden from search. Turn it on to get requests."}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={workerProfile.available}
              aria-label="Available for jobs"
              disabled={togglingAvail}
              onClick={handleToggleAvailability}
              className={cn(
                "relative h-8 w-14 shrink-0 rounded-full border-2 border-ink transition-colors disabled:opacity-60",
                workerProfile.available ? "bg-zest" : "bg-card"
              )}
            >
              <span
                className={cn(
                  "absolute left-[3px] top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border-2 border-ink bg-card shadow-nb-xs transition-transform",
                  workerProfile.available && "translate-x-[24px]",
                  togglingAvail && "animate-pulse-soft"
                )}
              />
            </button>
          </Card>

          {/* VERIFICATION */}
          {workerProfile.verificationStatus === "VERIFIED" && (
            <Card className="flex items-center gap-3 bg-zest p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-xs">
                <BadgeCheck className="h-5 w-5" strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-bold leading-tight">
                  You&apos;re verified <VerifiedBadge size="sm" />
                </div>
                <div className="mt-0.5 text-xs text-ink/70">Your profile shows the Verified badge to customers.</div>
              </div>
            </Card>
          )}

          {workerProfile.verificationStatus === "PENDING" && (
            <Card className="bg-sun p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-xs">
                  <Clock className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">Verification under review</div>
                  <p className="mt-1 text-xs leading-relaxed text-ink/75">
                    We&apos;re checking your ID. You&apos;ll appear in search as soon as you&apos;re approved — usually
                    within a few hours.
                  </p>
                  {DEMO_TOOLS && (
                    <Button
                      size="sm"
                      variant="dark"
                      className="mt-2.5"
                      loading={demoBusy}
                      onClick={handleDemoApprove}
                    >
                      Demo: approve me now
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}

          {workerProfile.verificationStatus === "UNVERIFIED" && (
            <Card className="p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-flame shadow-nb-xs">
                  <ShieldAlert className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">Get verified to appear in search</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Customers only see verified workers. Submit a valid ID and we&apos;ll review it — it takes about
                    a minute.
                  </p>
                  <Button
                    size="sm"
                    className="mt-2.5"
                    icon={<BadgeCheck className="h-4 w-4" strokeWidth={2.6} />}
                    onClick={() => setVerifyOpen(true)}
                  >
                    Verify my ID
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {workerProfile.verificationStatus === "REJECTED" && (
            <Card className="border-danger bg-danger-soft p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-xs">
                  <AlertCircle className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">Verification wasn&apos;t successful</div>
                  <p className="mt-1 text-xs leading-relaxed text-ink/75">
                    {workerProfile.verificationNote ??
                      "We couldn't confirm your ID. Check that your details are correct and the photo is clear, then try again."}
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-2.5"
                    icon={<BadgeCheck className="h-4 w-4" strokeWidth={2.6} />}
                    onClick={() => setVerifyOpen(true)}
                  >
                    Try again
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* PAYOUT ACCOUNT NUDGE */}
          {workerProfile.onboardingComplete && !workerProfile.payout && (
            <Link href="/worker/profile#payout" className="block">
              <Card className="flex items-center gap-3 bg-sun p-4 transition-transform hover:-translate-y-0.5 active:translate-y-0">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-xs">
                  <Landmark className="h-5 w-5" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">Add your payout account</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-ink/75">
                    Get paid automatically when customers pay. Without it, your earnings wait for manual payout.
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0" strokeWidth={2.8} />
              </Card>
            </Link>
          )}

          {/* STATS */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="bg-zest p-4 shadow-nb-sm">
              <div className="text-[10px] font-bold uppercase tracking-wide text-ink/70">This month</div>
              <div className="mt-1 font-display text-2xl leading-none">{formatNaira(stats.thisMonthEarnings)}</div>
              <div className="mt-1.5 text-xs font-semibold text-ink/70">
                {stats.thisMonthJobs} paid job{stats.thisMonthJobs === 1 ? "" : "s"}
              </div>
            </Card>
            <Card className="p-4 shadow-nb-sm">
              <div className="text-[10px] font-bold uppercase tracking-wide text-muted">Rating</div>
              <div className="mt-1 flex items-center gap-1 font-display text-2xl leading-none">
                {stats.rating != null ? (
                  <>
                    {stats.rating.toFixed(1)}
                    <Star className="h-4 w-4 fill-sun text-ink" strokeWidth={2.4} />
                  </>
                ) : (
                  "New"
                )}
              </div>
              <div className="mt-1.5 text-xs font-semibold text-muted">
                {stats.ratingsCount > 0
                  ? `${stats.ratingsCount} review${stats.ratingsCount === 1 ? "" : "s"}`
                  : "No reviews yet"}
              </div>
            </Card>
            <Card className="col-span-2 flex items-center justify-between gap-3 p-4 shadow-nb-sm">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-muted">Total jobs done</div>
                <div className="mt-0.5 text-xs text-muted">Completed and paid through Hustla</div>
              </div>
              <div className="font-display text-2xl leading-none">{stats.totalJobs}</div>
            </Card>
          </div>
          </div>

          <div className="space-y-4">
          {/* NEW REQUESTS */}
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="font-display text-lg uppercase tracking-tight">New requests</h2>
              <span className="rounded-full border-2 border-ink bg-sun px-2 py-0.5 text-[11px] font-bold shadow-nb-xs">
                {requests.length}
              </span>
            </div>

            {!bookings && !bookingsError && (
              <div className="h-32 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
            )}

            {bookingsError && (
              <Card className="flex items-center justify-between gap-3 p-4 text-sm">
                <span className="font-bold text-danger">Couldn&apos;t load jobs.</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setBookings(null);
                    setBookingsError(null);
                    loadBookings();
                  }}
                >
                  Try again
                </Button>
              </Card>
            )}

            {bookings && !bookingsError && requests.length === 0 && (
              <Card className="p-4 text-sm leading-relaxed text-muted">
                No new requests right now. Keep your availability on and respond fast when one arrives.
              </Card>
            )}

            {requests.length > 0 && (
              <div className="space-y-3">
                {requests.map((booking) => (
                  <RequestCard key={booking.id} booking={booking} />
                ))}
              </div>
            )}
          </section>

          {/* ACTIVE JOBS */}
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="font-display text-lg uppercase tracking-tight">Active jobs</h2>
              <Link
                href="/bookings"
                className="-my-2 inline-flex items-center gap-0.5 py-2 text-xs font-bold underline underline-offset-2"
              >
                All jobs <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.8} />
              </Link>
            </div>

            {!bookings && !bookingsError && (
              <div className="h-32 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
            )}

            {bookings && !bookingsError && activeJobs.length === 0 && (
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" strokeWidth={2.5} />}
                title="No active jobs yet"
                description="Accepted and in-progress jobs show up here. Keep your profile and photos fresh so customers pick you."
                className="py-7"
              />
            )}

            {activeJobs.length > 0 && (
              <div className="space-y-3">
                {activeJobs.map((booking) => (
                  <JobCard key={booking.id} booking={booking} />
                ))}
              </div>
            )}
          </section>
          </div>
        </div>
      </main>

      <Sheet
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        title="Verify your ID"
        description="Only verified workers appear in search. Your ID is used once, then deleted."
      >
        <VerificationForm onSubmitted={handleVerified} />
      </Sheet>
    </div>
  );
}
