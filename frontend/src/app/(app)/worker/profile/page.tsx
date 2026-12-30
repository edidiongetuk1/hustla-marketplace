"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { PayoutCard } from "@/components/worker/payout-card";
import {
  AreaPicker,
  PortfolioEditor,
  ProfilePhotoPicker,
  TradePicker,
  type GeoPoint,
} from "@/components/worker/profile-fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { TopBar } from "@/components/ui/top-bar";
import { api, errorMessage } from "@/lib/api";
import { findArea } from "@/lib/areas";
import type { PortfolioItem, WorkerMe } from "@/lib/types";

interface FormErrors {
  trade?: string;
  rate?: string;
  bio?: string;
  area?: string;
}

function ProfileEditForm({ profile, userName }: { profile: WorkerMe; userName: string }) {
  const { setWorkerProfile } = useAuth();
  const { toast } = useToast();

  const [tradeId, setTradeId] = useState(profile.tradeId ?? "");
  const [rateFrom, setRateFrom] = useState(profile.rateFrom != null ? String(profile.rateFrom) : "");
  const [bio, setBio] = useState(profile.bio);
  const [photoUrl, setPhotoUrl] = useState<string | null>(profile.photoUrl);
  const [area, setArea] = useState(profile.area);
  const [geo, setGeo] = useState<GeoPoint | null>(
    profile.lat != null && profile.lng != null && profile.area
      ? { lat: profile.lat, lng: profile.lng, label: profile.area }
      : null
  );
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(profile.portfolio);

  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setError(null);
    const next: FormErrors = {};

    if (!tradeId) next.trade = "Pick the trade you do.";

    const rate = Number(rateFrom.replace(/[^\d]/g, ""));
    if (!rateFrom.trim() || !Number.isFinite(rate) || rate < 500) {
      next.rate = "Enter a starting rate of at least ₦500.";
    }

    const trimmedBio = bio.trim();
    if (trimmedBio.length < 10) next.bio = "Write at least 10 characters about your work.";
    else if (trimmedBio.length > 600) next.bio = "Keep it under 600 characters.";

    const typedArea = area.trim();
    let center: { lat: number; lng: number; name: string } | null = null;
    if (typedArea) {
      if (geo && typedArea === geo.label) {
        center = { lat: geo.lat, lng: geo.lng, name: geo.label };
      } else {
        const found = findArea(typedArea);
        if (found) center = { lat: found.lat, lng: found.lng, name: found.name };
      }
    }
    if (!center) {
      next.area = typedArea
        ? "We couldn't find that area. Pick one from the suggestions."
        : "Tell customers which area you cover.";
    }

    setErrors(next);
    if (Object.keys(next).length > 0 || !center) return;

    const rateValue = Math.round(rate);
    const cleanPortfolio = portfolio.map((item) => ({ ...item, label: item.label.trim() || "Past work" }));

    setSaving(true);
    try {
      const updated = await api.workers.completeOnboarding({
        tradeId,
        bio: trimmedBio,
        area: center.name,
        lat: center.lat,
        lng: center.lng,
        rateFrom: rateValue,
        photoUrl,
        portfolio: cleanPortfolio,
      });
      setWorkerProfile(updated);
      setRateFrom(String(rateValue));
      setBio(trimmedBio);
      setArea(center.name);
      setGeo({ lat: center.lat, lng: center.lng, label: center.name });
      setPortfolio(updated.portfolio);
      toast("Profile updated. Customers will see your changes.", "success");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <TopBar title="Edit profile" subtitle="Changes are visible to customers right away" backHref="/worker" />

      <div className="space-y-4 px-4 pt-4 xl:px-8">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
          <div className="space-y-4">
        <Card className="p-5">
          <h2 className="mb-3 font-display text-lg uppercase tracking-tight">Profile photo</h2>
          <ProfilePhotoPicker
            name={userName}
            color={profile.avatarColor}
            photoUrl={photoUrl}
            onChange={setPhotoUrl}
          />
        </Card>

        <Card className="space-y-5 p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">Trade &amp; pricing</h2>

          <div>
            <span className="mb-1.5 block text-sm font-bold">
              Your trade<span className="text-danger"> *</span>
            </span>
            <TradePicker
              value={tradeId}
              onChange={(id) => {
                setTradeId(id);
                setErrors((prev) => ({ ...prev, trade: undefined }));
              }}
              invalid={!!errors.trade}
            />
            {errors.trade && (
              <p role="alert" className="mt-1.5 text-xs font-bold text-danger">
                {errors.trade}
              </p>
            )}
            {!errors.trade && tradeId === "other" && (
              <p className="mt-1.5 text-xs text-muted">
                No problem — describe what you do in your bio below so customers know what to book you for.
              </p>
            )}
          </div>

          <Field
            label="Starting rate"
            htmlFor="pf-rate"
            required
            error={errors.rate}
            hint="The lowest price customers can expect. You agree the final price on each job."
          >
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold">₦</span>
              <Input
                id="pf-rate"
                value={rateFrom}
                onChange={(e) => {
                  setRateFrom(e.target.value.replace(/[^\d]/g, ""));
                  setErrors((prev) => ({ ...prev, rate: undefined }));
                }}
                placeholder="e.g. 5000"
                inputMode="numeric"
                className="pl-8"
                invalid={!!errors.rate}
              />
            </div>
          </Field>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-display text-lg uppercase tracking-tight">About your work</h2>
          <Field
            label="Bio"
            htmlFor="pf-bio"
            required
            error={errors.bio}
            hint={`${bio.length}/600 — what you fix, how long you've done it and what makes you reliable.`}
          >
            <Textarea
              id="pf-bio"
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setErrors((prev) => ({ ...prev, bio: undefined }));
              }}
              rows={4}
              maxLength={600}
              invalid={!!errors.bio}
            />
          </Field>
        </Card>
          </div>

          <div className="space-y-4">
        <Card className="p-5">
          <h2 className="mb-3 font-display text-lg uppercase tracking-tight">Service area</h2>
          <AreaPicker
            value={area}
            onChange={(v) => {
              setArea(v);
              setErrors((prev) => ({ ...prev, area: undefined }));
            }}
            geo={geo}
            onGeoChange={setGeo}
            datalistId="pf-area-list"
            label="Your service area"
            error={errors.area}
          />
        </Card>

        <Card className="p-5">
          <h2 className="font-display text-lg uppercase tracking-tight">Past work</h2>
          <p className="mb-3 mt-1 text-xs text-muted">
            Up to 6 photos. Clear photos of finished jobs build customer trust.
          </p>
          <PortfolioEditor items={portfolio} onChange={setPortfolio} />
        </Card>

        {profile.verificationStatus !== "VERIFIED" && (
          <Card className="flex items-start gap-2.5 bg-sun p-4 text-xs leading-relaxed text-ink/80">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
            <span>
              <span className="font-bold">Your profile isn&apos;t visible in search yet.</span> Verify your ID from
              the{" "}
              <Link href="/worker" className="font-bold underline underline-offset-2">
                dashboard
              </Link>{" "}
              to go live.
            </span>
          </Card>
        )}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
            {error}
          </div>
        )}

        <Button
          size="lg"
          fullWidth
          loading={saving}
          icon={<Check className="h-5 w-5" strokeWidth={3} />}
          onClick={handleSave}
        >
          {saving ? "Saving…" : "Save changes"}
        </Button>

        <PayoutCard profile={profile} />
      </div>
    </div>
  );
}

export default function WorkerProfileEditPage() {
  const { user, workerProfile } = useAuth();

  if (!user || !workerProfile) {
    return (
      <div>
        <TopBar title="Edit profile" backHref="/worker" />
        <div className="space-y-4 px-4 pt-4">
          <div className="h-28 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
          <div className="h-64 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
        </div>
      </div>
    );
  }

  return <ProfileEditForm profile={workerProfile} userName={user.name} />;
}
