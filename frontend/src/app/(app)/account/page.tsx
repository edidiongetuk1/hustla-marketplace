"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronRight,
  LogOut,
  Pencil,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { TopBar } from "@/components/ui/top-bar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { api, errorMessage, IS_MOCK, resetDb } from "@/lib/api";
import { formatDate, formatNaira, formatPhone } from "@/lib/format";
import { getTrade } from "@/lib/trades";

export default function AccountPage() {
  const { user, workerProfile, setUser, logout } = useAuth();
  const { toast } = useToast();

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const isWorker = user.role === "WORKER";
  const trade = workerProfile?.tradeId ? getTrade(workerProfile.tradeId) : undefined;

  const openEdit = () => {
    setName(user.name);
    setEditError(null);
    setEditOpen(true);
  };

  const closeEdit = () => {
    if (saving) return;
    setEditOpen(false);
    setEditError(null);
  };

  const handleSaveName = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setEditError("Please enter your full name.");
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      const updated = await api.auth.updateMe({ name: trimmed });
      setUser(updated);
      setEditOpen(false);
      toast("Name updated.", "success");
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Full reload so the AppShell guard doesn't race a client-side redirect to /login.
  const handleLogout = () => {
    logout();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  };

  const handleReset = () => {
    resetDb();
    logout();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  };

  return (
    <div>
      <TopBar title="Account" subtitle="Your Hustla profile and settings" showBack={false} />

      <div className="grid grid-cols-1 gap-4 px-4 pt-4 xl:grid-cols-2 xl:items-start xl:px-8">
        {/* PROFILE */}
        <Card className="p-5">
          <div className="flex items-start gap-4">
            <Avatar
              name={user.name}
              color={workerProfile?.avatarColor ?? "#ffd23f"}
              photoUrl={workerProfile?.photoUrl}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-xl uppercase leading-tight tracking-tight">{user.name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge tone={isWorker ? "lime" : "sun"}>{isWorker ? "Worker" : "Customer"}</Badge>
                {isWorker && workerProfile?.verificationStatus === "VERIFIED" && <VerifiedBadge size="sm" />}
              </div>
              <p className="mt-2 break-all text-sm font-semibold text-muted">{user.email}</p>
              <p className="text-sm font-semibold text-muted">{formatPhone(user.phone)}</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon={<Pencil className="h-3.5 w-3.5" strokeWidth={2.6} />}
              onClick={openEdit}
            >
              Edit
            </Button>
          </div>
          <div className="mt-4 flex items-center gap-1.5 border-t-2 border-dashed border-ink/15 pt-3 text-xs font-semibold text-muted">
            <CalendarDays className="h-3.5 w-3.5" strokeWidth={2.4} />
            On Hustla since {formatDate(user.createdAt, true)}
          </div>
        </Card>

        {/* WORKER PUBLIC PROFILE */}
        {isWorker && workerProfile?.onboardingComplete && (
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg uppercase tracking-tight">Public profile</h2>
              <Badge tone={workerProfile.available ? "lime" : "muted"}>
                {workerProfile.available ? "Available" : "Unavailable"}
              </Badge>
            </div>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Trade</span>
                <span className="font-bold">{trade?.name ?? "—"}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Starting rate</span>
                <span className="font-bold">{formatNaira(workerProfile.rateFrom)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Service area</span>
                <span className="truncate font-bold">{workerProfile.area || "—"}</span>
              </div>
            </div>
            <Link
              href="/worker/profile"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ink bg-card px-4 py-3 text-sm font-bold shadow-nb transition-[transform,box-shadow] duration-100 hover:bg-paper active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              <Pencil className="h-4 w-4" strokeWidth={2.6} />
              Edit public profile
            </Link>
          </Card>
        )}

        {/* PRIVACY */}
        <Card className="overflow-hidden p-0">
          <Link
            href="/privacy"
            className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-paper"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 border-ink bg-paper">
              <ShieldCheck className="h-4 w-4" strokeWidth={2.5} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-tight">Privacy notice</span>
              <span className="mt-0.5 block text-xs text-muted">
                How we protect your data under the NDPA
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted" strokeWidth={2.6} />
          </Link>
        </Card>

        {/* DEMO CONTROLS */}
        {IS_MOCK && (
          <Card className="bg-sun p-4">
            <h2 className="font-display text-base uppercase tracking-tight">Demo mode</h2>
            <p className="mt-1 text-sm font-medium leading-relaxed text-ink/80">
              Hustla is running on sample data stored in this browser. Reset to bring back the original demo workers,
              bookings and accounts. The demo login code is always 123456.
            </p>
            <Button
              variant="secondary"
              className="mt-3"
              icon={<RotateCcw className="h-4 w-4" strokeWidth={2.6} />}
              onClick={handleReset}
            >
              Reset demo data
            </Button>
          </Card>
        )}

        {/* LOGOUT */}
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          className="text-danger xl:col-span-2"
          icon={<LogOut className="h-5 w-5" strokeWidth={2.6} />}
          onClick={handleLogout}
        >
          Log out
        </Button>

        <p className="pb-2 text-center text-[11px] text-muted xl:col-span-2">
          Hustla v1 · Built for Nigeria · {user.role === "WORKER" ? "Worker account" : "Customer account"}
        </p>
      </div>

      {/* EDIT NAME SHEET */}
      <Sheet
        open={editOpen}
        onClose={closeEdit}
        title="Edit your name"
        description="This is the name customers and workers see on bookings."
      >
        <Field label="Full name" htmlFor="account-name" required error={editError}>
          <Input
            id="account-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setEditError(null);
            }}
            autoComplete="name"
            maxLength={80}
            autoFocus
          />
        </Field>
        <p className="mt-2 text-xs text-muted">
          You log in with your email ({user.email}). Your phone number is shared with a worker only after they accept
          your booking.
        </p>
        <div className="mt-5 space-y-2.5">
          <Button size="lg" fullWidth loading={saving} onClick={handleSaveName}>
            Save changes
          </Button>
          <Button variant="ghost" fullWidth disabled={saving} onClick={closeEdit}>
            Cancel
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
