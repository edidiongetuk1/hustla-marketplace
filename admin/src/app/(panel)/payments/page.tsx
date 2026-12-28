"use client";

import { useState } from "react";
import { Receipt, RefreshCw, Wallet } from "lucide-react";
import { adminApi } from "@/lib/api";
import { cn, formatDateTime, formatNaira, timeAgo } from "@/lib/format";
import { PAYMENT_STATUS_LABEL, PAYMENT_STATUS_TONE } from "@/lib/labels";
import type { AdminPaymentsResult, PaymentStatus } from "@/lib/types";
import { useAdminQuery } from "@/lib/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorBanner, PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/spinner";

type StatusFilter = "all" | PaymentStatus;

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "pending", label: "Pending" },
  { key: "failed", label: "Failed" },
  { key: "abandoned", label: "Abandoned" },
];

export default function PaymentsPage() {
  const [status, setStatus] = useState<StatusFilter>("all");
  const { data, loading, error, reload } = useAdminQuery<AdminPaymentsResult>(
    `payments:${status}`,
    () => adminApi.payments(status)
  );

  const payments = data?.payments ?? null;
  const totals = data?.totals ?? null;

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Every checkout started on Hustla and the 10% commission split. Worker payouts are settled manually in v1."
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

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Collected (paid only)</p>
            <p className="mt-1 font-display text-2xl leading-none">{totals ? formatNaira(totals.collected) : "—"}</p>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-zest shadow-nb-sm">
            <Wallet className="h-5 w-5" strokeWidth={2.4} />
          </span>
        </Card>
        <Card className="flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Commission (10%)</p>
            <p className="mt-1 font-display text-2xl leading-none">{totals ? formatNaira(totals.commission) : "—"}</p>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-sun shadow-nb-sm">
            <Receipt className="h-5 w-5" strokeWidth={2.4} />
          </span>
        </Card>
        <Card className="flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Worker payouts owed</p>
            <p className="mt-1 font-display text-2xl leading-none">{totals ? formatNaira(totals.payouts) : "—"}</p>
          </div>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-[#7dd3fc] shadow-nb-sm">
            <Wallet className="h-5 w-5" strokeWidth={2.4} />
          </span>
        </Card>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter payments by status">
        {FILTERS.map((item) => {
          const active = status === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatus(item.key)}
              className={cn(
                "rounded-full border-2 border-ink px-3.5 py-2 text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40",
                active ? "bg-ink text-paper shadow-nb-sm" : "bg-card hover:bg-paper"
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {error && <ErrorBanner message={error} />}

      {!payments ? (
        loading ? <LoadingBlock label="Loading payments…" /> : null
      ) : payments.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-5 w-5" strokeWidth={2.4} />}
          title="No payments here"
          hint="No payments match this filter yet."
        />
      ) : (
        <>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
            {payments.length} {payments.length === 1 ? "payment" : "payments"}
            {loading && " · updating…"}
          </p>
          <Card className={cn("overflow-hidden transition-opacity", loading && "opacity-60")}>
            <div className="max-h-[70vh] overflow-auto">
              <table className="nb-table w-full min-w-[980px] border-collapse">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Booking</th>
                    <th>Customer</th>
                    <th>Worker</th>
                    <th>Amount</th>
                    <th>Commission</th>
                    <th>Payout</th>
                    <th>Status</th>
                    <th>Paid</th>
                    <th>Started</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.reference}>
                      <td className="whitespace-nowrap font-bold">{p.reference}</td>
                      <td className="whitespace-nowrap">{p.bookingReference}</td>
                      <td>{p.customerName}</td>
                      <td>{p.workerName}</td>
                      <td className="whitespace-nowrap font-bold">{formatNaira(p.amount)}</td>
                      <td className="whitespace-nowrap">{formatNaira(p.commission)}</td>
                      <td className="whitespace-nowrap">{formatNaira(p.payout)}</td>
                      <td>
                        <Badge tone={PAYMENT_STATUS_TONE[p.status]}>{PAYMENT_STATUS_LABEL[p.status]}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-xs">
                        {p.paidAt ? (
                          <>
                            <p className="font-bold">{formatDateTime(p.paidAt)}</p>
                            <p className="text-muted">{timeAgo(p.paidAt)}</p>
                          </>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs text-muted">{timeAgo(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="mt-3 text-xs text-muted">
            Totals at the top always cover paid payments only, whichever filter is active. Commission is 10% of the
            agreed price; the rest is what the worker is owed.
          </p>
        </>
      )}
    </div>
  );
}
