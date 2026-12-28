"use client";

import { useEffect, useState } from "react";
import { Ban, RefreshCw, Search, Star, Users } from "lucide-react";
import { adminApi, errorMessage } from "@/lib/api";
import { cn, formatNaira, formatPhone, initials } from "@/lib/format";
import { VERIFICATION_STATUS_LABEL, VERIFICATION_STATUS_TONE } from "@/lib/labels";
import type { AdminWorker } from "@/lib/types";
import { useAdminQuery } from "@/lib/use-admin-query";
import { useAdminStats } from "@/components/providers/admin-stats-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { EmptyState, ErrorBanner, PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/spinner";

type StatusFilter = "ALL" | "PENDING" | "UNVERIFIED" | "VERIFIED" | "REJECTED";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "PENDING", label: "Pending" },
  { key: "UNVERIFIED", label: "Unverified" },
  { key: "VERIFIED", label: "Verified" },
  { key: "REJECTED", label: "Rejected" },
];

function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "relative inline-flex h-7 w-[52px] shrink-0 items-center rounded-full border-2 border-ink px-0.5 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40 disabled:opacity-50",
        checked ? "bg-zest" : "bg-line"
      )}
    >
      <span
        className={cn(
          "block h-5 w-5 rounded-full border-2 border-ink bg-card transition-transform",
          checked ? "translate-x-[24px]" : "translate-x-0"
        )}
      />
    </button>
  );
}

export default function WorkersPage() {
  const { toast } = useToast();
  const { refresh: refreshStats } = useAdminStats();
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(q.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [q]);

  const { data, setData, loading, error, reload } = useAdminQuery<{ workers: AdminWorker[] }>(
    `workers:${status}:${query}`,
    () => adminApi.workers(status, query)
  );
  const items = data?.workers ?? null;

  const [busy, setBusy] = useState<{ id: string; field: "available" | "suspended" } | null>(null);

  async function patchWorker(
    worker: AdminWorker,
    patch: { available?: boolean; suspended?: boolean },
    successMessage: string,
    tone: "success" | "info" = "success"
  ) {
    if (busy) return;
    setBusy({ id: worker.id, field: patch.suspended !== undefined ? "suspended" : "available" });
    try {
      const updated = await adminApi.updateWorker(worker.id, patch);
      setData((current) =>
        current ? { workers: current.workers.map((w) => (w.id === updated.id ? updated : w)) } : current
      );
      toast(successMessage, tone);
      refreshStats();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Workers"
        description="Everyone who offers services on Hustla. Suspend a worker to hide them from search, their public profile and new bookings."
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

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter workers by verification status">
          {STATUS_FILTERS.map((item) => {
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
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search name, phone, trade, area…"
            className="py-2.5 pl-10 text-sm"
            aria-label="Search workers"
          />
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {!items ? (
        loading ? <LoadingBlock label="Loading workers…" /> : null
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" strokeWidth={2.4} />}
          title="No workers found"
          hint="Try a different status filter or search term."
        />
      ) : (
        <>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
            {items.length} {items.length === 1 ? "worker" : "workers"}
            {loading && " · updating…"}
          </p>
          <Card className={cn("overflow-hidden transition-opacity", loading && "opacity-60")}>
            <div className="max-h-[70vh] overflow-auto">
              <table className="nb-table w-full min-w-[1040px] border-collapse">
                <thead>
                  <tr>
                    <th>Worker</th>
                    <th>Phone</th>
                    <th>Trade / Area</th>
                    <th>Rate from</th>
                    <th>Rating</th>
                    <th>Jobs</th>
                    <th>Verification</th>
                    <th>Available</th>
                    <th>Suspended</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((w) => (
                    <tr key={w.id} className={cn(w.suspended && "bg-danger-soft/50")}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 border-ink bg-paper text-xs font-bold">
                            {initials(w.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="leading-tight font-bold">{w.name}</p>
                            <p className="text-xs text-muted">
                              {w.id}
                              {!w.onboardingComplete && " · onboarding incomplete"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">{formatPhone(w.phone)}</td>
                      <td>
                        <p className="font-medium">{w.tradeName}</p>
                        <p className="text-xs text-muted">{w.area || "—"}</p>
                      </td>
                      <td className="whitespace-nowrap font-bold">{formatNaira(w.rateFrom)}</td>
                      <td className="whitespace-nowrap">
                        {w.rating != null ? (
                          <span className="inline-flex items-center gap-1 font-bold">
                            <Star className="h-3.5 w-3.5 fill-sun text-ink" strokeWidth={2.4} />
                            {w.rating.toFixed(1)}
                            <span className="text-xs font-medium text-muted">({w.ratingsCount})</span>
                          </span>
                        ) : (
                          <span className="text-xs text-muted">No ratings</span>
                        )}
                      </td>
                      <td>{w.jobsCompleted}</td>
                      <td>
                        <Badge tone={VERIFICATION_STATUS_TONE[w.verificationStatus]}>
                          {VERIFICATION_STATUS_LABEL[w.verificationStatus]}
                        </Badge>
                        {w.verificationStatus === "REJECTED" && w.verificationNote && (
                          <p className="mt-1 max-w-[190px] text-xs text-muted" title={w.verificationNote}>
                            {w.verificationNote}
                          </p>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={w.available}
                            disabled={busy != null}
                            label={`Toggle availability for ${w.name}`}
                            onChange={() =>
                              patchWorker(
                                w,
                                { available: !w.available },
                                `${w.name} marked ${w.available ? "unavailable" : "available"}.`,
                                "info"
                              )
                            }
                          />
                          <span className="text-xs font-bold text-muted">{w.available ? "Yes" : "No"}</span>
                        </div>
                      </td>
                      <td>
                        {w.suspended ? (
                          <Button
                            variant="primary"
                            size="sm"
                            loading={busy?.id === w.id && busy.field === "suspended"}
                            disabled={busy != null}
                            onClick={() => patchWorker(w, { suspended: false }, `${w.name} is back on the platform.`)}
                          >
                            Unsuspend
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Ban className="h-3.5 w-3.5" strokeWidth={2.6} />}
                            loading={busy?.id === w.id && busy.field === "suspended"}
                            disabled={busy != null}
                            onClick={() =>
                              patchWorker(
                                w,
                                { suspended: true },
                                `${w.name} suspended — hidden from search and new bookings.`,
                                "info"
                              )
                            }
                          >
                            Suspend
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="mt-3 text-xs text-muted">
            Suspended workers keep their account and history but disappear from search, public profiles and new bookings.
            Unverified or rejected workers are never shown to customers.
          </p>
        </>
      )}
    </div>
  );
}
