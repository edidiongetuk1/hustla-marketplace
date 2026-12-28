"use client";

import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  RefreshCw,
  Scale,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { cn, formatNaira } from "@/lib/format";
import { BOOKING_STATUSES, BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE } from "@/lib/labels";
import { useAdminStats } from "@/components/providers/admin-stats-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorBanner, PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/spinner";

const LINK_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl border-2 border-ink px-4 py-3 text-sm font-bold leading-none shadow-nb transition-[transform,box-shadow,background-color] duration-100 hover:bg-ink/90 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40";

function StatCard({
  label,
  value,
  hint,
  icon,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">{label}</p>
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink shadow-nb-sm", accent)}>
          {icon}
        </span>
      </div>
      <div>
        <p className="font-display text-3xl leading-none">{value}</p>
        <p className="mt-2 text-xs font-medium text-muted">{hint}</p>
      </div>
    </Card>
  );
}

export default function OverviewPage() {
  const { stats, loading, error, refresh } = useAdminStats();

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Live snapshot of Hustla — people, bookings and money."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={refresh}
            disabled={loading}
            icon={<RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} strokeWidth={2.6} />}
          >
            Refresh
          </Button>
        }
      />

      {error && <ErrorBanner message={error} />}

      {!stats ? (
        loading ? (
          <LoadingBlock label="Crunching the numbers…" />
        ) : null
      ) : (
        <div className="space-y-6">
          {/* Queue shortcuts */}
          <div className="grid gap-4 md:grid-cols-2">
            <Link
              href="/verifications"
              className={cn(
                "group flex flex-col justify-between gap-4 rounded-2xl border-2 border-ink p-5 shadow-nb transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40",
                stats.pendingVerifications > 0 ? "bg-sun" : "bg-card"
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-ink/70">Verification queue</p>
                  <p className="mt-1 font-display text-4xl leading-none">{stats.pendingVerifications}</p>
                  <p className="mt-2 text-sm font-medium text-ink/75">
                    {stats.pendingVerifications > 0
                      ? stats.pendingVerifications === 1
                        ? "Worker waiting for an ID check before going live."
                        : "Workers waiting for an ID check before going live."
                      : "All caught up — nobody is waiting for an ID check."}
                  </p>
                </div>
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-sm">
                  <ShieldCheck className="h-6 w-6" strokeWidth={2.4} />
                </span>
              </div>
              <span className={cn(LINK_BUTTON, "w-fit bg-ink text-paper")}>
                Review verifications
                <ArrowRight className="h-4 w-4" strokeWidth={2.6} />
              </span>
            </Link>

            <Link
              href="/disputes"
              className={cn(
                "group flex flex-col justify-between gap-4 rounded-2xl border-2 border-ink p-5 shadow-nb transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40",
                stats.openDisputes > 0 ? "bg-danger-soft" : "bg-card"
              )}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-ink/70">Open disputes</p>
                  <p className="mt-1 font-display text-4xl leading-none">{stats.openDisputes}</p>
                  <p className="mt-2 text-sm font-medium text-ink/75">
                    {stats.openDisputes > 0
                      ? stats.openDisputes === 1
                        ? "Booking reported by a customer or worker needs a decision."
                        : "Bookings reported by a customer or worker need a decision."
                      : "No open disputes. Nice and quiet."}
                  </p>
                </div>
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-sm">
                  <Scale className="h-6 w-6" strokeWidth={2.4} />
                </span>
              </div>
              <span className={cn(LINK_BUTTON, "w-fit bg-ink text-paper")}>
                Resolve disputes
                <ArrowRight className="h-4 w-4" strokeWidth={2.6} />
              </span>
            </Link>
          </div>

          {/* Money */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Collected from customers"
              value={formatNaira(stats.money.collected)}
              hint={`${stats.money.paidCount} paid ${stats.money.paidCount === 1 ? "payment" : "payments"}`}
              icon={<Wallet className="h-5 w-5" strokeWidth={2.4} />}
              accent="bg-zest"
            />
            <StatCard
              label="Platform commission (10%)"
              value={formatNaira(stats.money.commission)}
              hint="Hustla's cut of paid jobs"
              icon={<CheckCircle2 className="h-5 w-5" strokeWidth={2.4} />}
              accent="bg-sun"
            />
            <StatCard
              label="Owed to workers"
              value={formatNaira(stats.money.payouts)}
              hint="90% of paid jobs — settled manually in v1"
              icon={<Users className="h-5 w-5" strokeWidth={2.4} />}
              accent="bg-[#7dd3fc]"
            />
            <StatCard
              label="Pending payments"
              value={String(stats.money.pendingCount)}
              hint="Started checkout but not paid yet"
              icon={<Clock className="h-5 w-5" strokeWidth={2.4} />}
              accent="bg-blush"
            />
          </div>

          {/* People + workers */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-4 flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl border-2 border-ink bg-volt text-white shadow-nb-sm">
                  <Users className="h-5 w-5" strokeWidth={2.4} />
                </span>
                <h2 className="font-display text-lg">Users</h2>
              </div>
              <div className="grid grid-cols-3 divide-x-2 divide-line">
                <div className="pr-4">
                  <p className="font-display text-3xl leading-none">{stats.users.customers}</p>
                  <p className="mt-1.5 text-xs font-bold uppercase tracking-wider text-muted">Customers</p>
                </div>
                <div className="px-4">
                  <p className="font-display text-3xl leading-none">{stats.users.workers}</p>
                  <p className="mt-1.5 text-xs font-bold uppercase tracking-wider text-muted">Worker accounts</p>
                </div>
                <div className="pl-4">
                  <p className="font-display text-3xl leading-none">{stats.users.total}</p>
                  <p className="mt-1.5 text-xs font-bold uppercase tracking-wider text-muted">Total</p>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border-2 border-ink bg-zest shadow-nb-sm">
                    <ShieldCheck className="h-5 w-5" strokeWidth={2.4} />
                  </span>
                  <h2 className="font-display text-lg">Workers by verification</h2>
                </div>
                <Link href="/workers" className="text-xs font-bold underline underline-offset-2 hover:text-volt">
                  Manage
                </Link>
              </div>
              <ul className="divide-y-2 divide-line text-sm">
                {(
                  [
                    ["Verified", stats.workers.verified, "bg-zest"],
                    ["Pending review", stats.workers.pending, "bg-sun"],
                    ["Unverified", stats.workers.unverified, "bg-line"],
                    ["Rejected", stats.workers.rejected, "bg-danger"],
                    ["Suspended", stats.workers.suspended, "bg-ink"],
                  ] as const
                ).map(([label, count, dot]) => (
                  <li key={label} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                    <span className="flex items-center gap-2 font-medium">
                      <span className={cn("h-3 w-3 rounded-full border-2 border-ink", dot)} />
                      {label}
                      {label === "Suspended" && (
                        <span className="text-xs font-normal text-muted">— hidden from search &amp; bookings</span>
                      )}
                    </span>
                    <span className="font-display text-base">{count}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* Bookings by status */}
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl border-2 border-ink bg-sun shadow-nb-sm">
                  <CalendarDays className="h-5 w-5" strokeWidth={2.4} />
                </span>
                <h2 className="font-display text-lg">Bookings by status</h2>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral">Total {stats.bookings.total}</Badge>
                <Badge tone="volt">Active now {stats.bookings.active}</Badge>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {BOOKING_STATUSES.map((status) => {
                const count = stats.bookings.byStatus[status] ?? 0;
                return (
                  <div
                    key={status}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border-2 border-ink px-4 py-3",
                      count > 0 ? "bg-paper" : "bg-paper/40 opacity-60"
                    )}
                  >
                    <div>
                      <p className="font-display text-2xl leading-none">{count}</p>
                      <p className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                        {BOOKING_STATUS_LABEL[status]}
                      </p>
                    </div>
                    <Badge tone={BOOKING_STATUS_TONE[status]}>{BOOKING_STATUS_LABEL[status]}</Badge>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-muted">
              Active = requested, accepted or in progress.{" "}
              <Link href="/bookings" className="font-bold underline underline-offset-2 hover:text-volt">
                Open all bookings
              </Link>
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
