"use client";

import { useEffect, useState } from "react";
import { Ban, Check, Eye, Inbox, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { adminApi, errorMessage } from "@/lib/api";
import { cn, formatDateTime, formatPhone, initials, timeAgo } from "@/lib/format";
import {
  ID_TYPE_LABEL,
  VERIFICATION_STATUS_LABEL,
  VERIFICATION_STATUS_TONE,
} from "@/lib/labels";
import type { AdminVerification } from "@/lib/types";
import { useAdminQuery } from "@/lib/use-admin-query";
import { useAdminStats } from "@/components/providers/admin-stats-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorBanner, PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/spinner";

type Tab = "PENDING" | "VERIFIED" | "REJECTED" | "ALL";

const TABS: { key: Tab; label: string }[] = [
  { key: "PENDING", label: "Pending" },
  { key: "VERIFIED", label: "Verified" },
  { key: "REJECTED", label: "Rejected" },
  { key: "ALL", label: "All" },
];

function InfoChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-paper px-2.5 py-1">
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</span>
      <span className="font-bold">{value}</span>
    </span>
  );
}

export default function VerificationsPage() {
  const { toast } = useToast();
  const { stats, refresh: refreshStats } = useAdminStats();
  const [tab, setTab] = useState<Tab>("PENDING");

  const { data, loading, error, reload } = useAdminQuery<{ verifications: AdminVerification[] }>(
    `verifications:${tab}`,
    () => adminApi.verifications(tab)
  );
  const items = data?.verifications ?? null;

  const [busyId, setBusyId] = useState<number | null>(null);
  const [viewing, setViewing] = useState<AdminVerification | null>(null);
  const [doc, setDoc] = useState<{ for: AdminVerification; url: string | null; error: string | null } | null>(null);

  const [rejecting, setRejecting] = useState<AdminVerification | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [rejectSaving, setRejectSaving] = useState(false);

  // Load the private ID document as a blob while the viewer is open; revoke it on close.
  useEffect(() => {
    if (!viewing || !viewing.hasDocument) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    adminApi.verificationDocument(viewing.id).then(
      (blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setDoc({ for: viewing, url: objectUrl, error: null });
      },
      (err) => {
        if (!cancelled) setDoc({ for: viewing, url: null, error: errorMessage(err) });
      }
    );
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [viewing]);

  // Each open creates a fresh `viewing` object, so stale document results never match.
  const docForViewing = viewing && doc?.for === viewing ? doc : null;
  const docUrl = docForViewing?.url ?? null;
  const docError = viewing
    ? !viewing.hasDocument
      ? "That ID document is no longer available."
      : (docForViewing?.error ?? null)
    : null;
  const docLoading = !!viewing && viewing.hasDocument && docForViewing === null;

  function openViewer(v: AdminVerification) {
    setViewing({ ...v });
  }

  async function approve(v: AdminVerification) {
    if (busyId != null) return;
    setBusyId(v.id);
    try {
      await adminApi.approveVerification(v.id);
      toast(`Approved — ${v.workerName} is now live in search.`, "success");
      setViewing((current) => (current?.id === v.id ? null : current));
      refreshStats();
      await reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  }

  function openReject(v: AdminVerification) {
    setRejecting(v);
    setNote("");
    setNoteError(null);
  }

  async function submitReject() {
    if (!rejecting || rejectSaving) return;
    const trimmed = note.trim();
    if (trimmed.length < 3) {
      setNoteError("Add a short reason so the worker knows what to fix.");
      return;
    }
    if (trimmed.length > 300) {
      setNoteError("Keep the reason under 300 characters.");
      return;
    }
    setRejectSaving(true);
    setNoteError(null);
    try {
      await adminApi.rejectVerification(rejecting.id, trimmed);
      toast(`Rejected — ${rejecting.workerName} can fix it and resubmit.`, "info");
      setViewing((current) => (current?.id === rejecting.id ? null : current));
      setRejecting(null);
      refreshStats();
      await reload();
    } catch (err) {
      setNoteError(errorMessage(err));
    } finally {
      setRejectSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Verifications"
        description="Review worker IDs. Approving makes a worker discoverable; rejecting sends them a reason and lets them resubmit. ID documents are deleted as soon as a decision is recorded."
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

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Filter verifications by status">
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
              {item.key === "PENDING" && stats != null && (
                <span
                  className={cn(
                    "inline-flex min-w-5 items-center justify-center rounded-full border-2 border-ink px-1.5 py-0.5 text-[10px] leading-none",
                    active ? "bg-sun text-ink" : "bg-sun text-ink"
                  )}
                >
                  {stats.pendingVerifications}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && <ErrorBanner message={error} />}

      {!items ? (
        loading ? <LoadingBlock label="Loading verifications…" /> : null
      ) : items.length === 0 ? (
        tab === "PENDING" ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" strokeWidth={2.4} />}
            title="No pending verifications"
            hint="When a worker submits their ID, it lands here for review."
          />
        ) : (
          <EmptyState
            icon={<Inbox className="h-5 w-5" strokeWidth={2.4} />}
            title="Nothing here yet"
            hint="No verifications match this filter."
          />
        )
      ) : (
        <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
          {items.map((v) => {
            const tone = VERIFICATION_STATUS_TONE[v.status];
            return (
              <Card key={v.id} className="p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 items-start gap-4">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper font-display text-base shadow-nb-sm">
                      {initials(v.workerName)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg leading-tight">{v.workerName}</h3>
                        <Badge tone={tone}>{VERIFICATION_STATUS_LABEL[v.status]}</Badge>
                        <span className="text-xs font-medium text-muted">{v.workerId}</span>
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {v.tradeName} · {v.area || "No area yet"} · {formatPhone(v.workerPhone)}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs">
                        <InfoChip label="ID" value={ID_TYPE_LABEL[v.idType]} />
                        <InfoChip label="Submitted" value={`${formatDateTime(v.createdAt)} · ${timeAgo(v.createdAt)}`} />
                        {v.reviewedAt && <InfoChip label="Reviewed" value={formatDateTime(v.reviewedAt)} />}
                      </div>
                      {v.note && (
                        <p className="mt-3 rounded-xl border-2 border-ink bg-danger-soft px-3 py-2 text-sm">
                          <span className="font-bold">Reason sent to worker: </span>
                          {v.note}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
                    {v.status === "PENDING" ? (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Eye className="h-3.5 w-3.5" strokeWidth={2.6} />}
                          onClick={() => openViewer(v)}
                        >
                          View ID
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          icon={<Ban className="h-3.5 w-3.5" strokeWidth={2.6} />}
                          disabled={busyId != null}
                          onClick={() => openReject(v)}
                        >
                          Reject
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<Check className="h-3.5 w-3.5" strokeWidth={3} />}
                          loading={busyId === v.id}
                          disabled={busyId != null}
                          onClick={() => approve(v)}
                        >
                          Approve
                        </Button>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-muted">
                        {v.status === "VERIFIED" ? "Worker approved" : "Waiting for resubmission"} · ID document deleted
                      </span>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ID document viewer */}
      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title="ID document"
        subtitle={
          viewing
            ? `${viewing.workerName} · ${ID_TYPE_LABEL[viewing.idType]} · submitted ${timeAgo(viewing.createdAt)}`
            : undefined
        }
        size="lg"
        footer={
          viewing?.status === "PENDING" ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  const target = viewing;
                  setViewing(null);
                  openReject(target);
                }}
              >
                Reject…
              </Button>
              <Button
                variant="primary"
                icon={<Check className="h-4 w-4" strokeWidth={3} />}
                loading={busyId === viewing.id}
                disabled={busyId != null}
                onClick={() => approve(viewing)}
              >
                Approve worker
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setViewing(null)}>
              Close
            </Button>
          )
        }
      >
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-xl border-2 border-ink bg-sun/70 px-3 py-2 text-xs font-bold">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2.6} />
            <span>Private document — admins only. It is deleted automatically the moment you approve or reject.</span>
          </div>
          {docLoading && <LoadingBlock label="Loading ID document…" />}
          {docError && (
            <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-4 py-3 text-sm font-bold">
              {docError}
            </div>
          )}
          {docUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={docUrl}
              alt={`ID document uploaded by ${viewing?.workerName ?? "worker"}`}
              className="mx-auto max-h-[60vh] w-auto rounded-xl border-2 border-ink bg-card object-contain shadow-nb"
            />
          )}
        </div>
      </Modal>

      {/* Reject with a reason */}
      <Modal
        open={!!rejecting}
        onClose={() => {
          if (!rejectSaving) setRejecting(null);
        }}
        title="Reject verification"
        subtitle={rejecting ? `${rejecting.workerName} · ${rejecting.tradeName} · ${rejecting.area}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejecting(null)} disabled={rejectSaving}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={<Ban className="h-4 w-4" strokeWidth={2.6} />}
              loading={rejectSaving}
              onClick={submitReject}
            >
              Reject &amp; delete ID
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">
            The worker sees this note on their dashboard and can upload a new ID to try again. The uploaded ID document
            is deleted immediately.
          </p>
          <Field
            label="Reason for rejection"
            htmlFor="reject-note"
            required
            error={noteError}
            hint="3–300 characters. Be specific so they know what to fix."
          >
            <Textarea
              id="reject-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (noteError) setNoteError(null);
              }}
              invalid={!!noteError}
              placeholder="e.g. The photo is blurry — retake it in good light with all four corners visible."
              autoFocus
            />
          </Field>
          <p className="text-right text-xs text-muted">{note.trim().length}/300</p>
        </div>
      </Modal>
    </div>
  );
}
