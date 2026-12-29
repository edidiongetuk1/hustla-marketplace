"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Clock, Info, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import {
  AreaPicker,
  PortfolioEditor,
  ProfilePhotoPicker,
  TradePicker,
  type GeoPoint,
} from "@/components/worker/profile-fields";
import { VerificationForm } from "@/components/worker/verification-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { api, errorMessage } from "@/lib/api";
import { findArea } from "@/lib/areas";
import { cn } from "@/lib/format";
import type { PortfolioItem, WorkerMe } from "@/lib/types";

const STEP_LABELS = ["Trade", "Area", "Work", "Verify"];

const HEADINGS = [
  {
    title: "Set up your worker profile",
    sub: "Tell customers what you do and what you charge. You can edit this anytime.",
  },
  {
    title: "Where do you work?",
    sub: "We use this to show you to customers searching nearby.",
  },
  {
    title: "Show off your past work",
    sub: "Add up to 6 photos of jobs you've done. Profiles with photos get booked more.",
  },
  {
    title: "Verify your ID",
    sub: "Customers only see verified workers. It takes about a minute.",
  },
];

interface StepErrors {
  trade?: string;
  rate?: string;
  bio?: string;
}

export default function WorkerOnboardingPage() {
  const router = useRouter();
  const { user, workerProfile, setWorkerProfile } = useAuth();
  const { toast } = useToast();

  const [step, setStep] = useState(0);

  // Step 0: trade, rate, bio, photo
  const [tradeId, setTradeId] = useState("");
  const [rateFrom, setRateFrom] = useState("");
  const [bio, setBio] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<StepErrors>({});

  // Step 1: area
  const [area, setArea] = useState("");
  const [geo, setGeo] = useState<GeoPoint | null>(null);

  // Step 2: past work
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);

  // Step 3: verification
  const [savedProfile, setSavedProfile] = useState<WorkerMe | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const goTo = (next: number) => {
    setError(null);
    setStep(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const validateStep0 = (): boolean => {
    const next: StepErrors = {};
    if (!tradeId) next.trade = "Pick the trade you do.";
    const rate = Number(rateFrom.replace(/[^\d]/g, ""));
    if (!rateFrom.trim() || !Number.isFinite(rate) || rate < 500) {
      next.rate = "Enter a starting rate of at least ₦500.";
    }
    const trimmedBio = bio.trim();
    if (trimmedBio.length < 10) next.bio = "Write at least 10 characters about your work.";
    else if (trimmedBio.length > 600) next.bio = "Keep it under 600 characters.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleStep0Continue = () => {
    if (validateStep0()) goTo(1);
  };

  const handleAreaContinue = () => {
    setError(null);
    const typed = area.trim();
    if (!typed) {
      setError("Enter the area you cover, or tap Use GPS.");
      return;
    }
    let resolved: { lat: number; lng: number; name: string } | null = null;
    if (geo && typed === geo.label) {
      resolved = { lat: geo.lat, lng: geo.lng, name: geo.label };
    } else {
      const found = findArea(typed);
      if (found) resolved = { lat: found.lat, lng: found.lng, name: found.name };
    }
    if (!resolved) {
      setError("We couldn't find that area. Pick one from the suggestions or use your location.");
      return;
    }
    setGeo({ lat: resolved.lat, lng: resolved.lng, label: resolved.name });
    setArea(resolved.name);
    goTo(2);
  };

  const handleSaveAndContinue = async () => {
    setError(null);
    const typed = area.trim();
    let center: { lat: number; lng: number; name: string } | null = null;
    if (geo && typed === geo.label) {
      center = { lat: geo.lat, lng: geo.lng, name: geo.label };
    } else {
      const found = findArea(typed);
      if (found) center = { lat: found.lat, lng: found.lng, name: found.name };
    }
    if (!center) {
      setError("We couldn't find your service area. Go back and pick one from the list.");
      return;
    }
    setSaving(true);
    try {
      const rate = Math.round(Number(rateFrom.replace(/[^\d]/g, "")));
      const profile = await api.workers.completeOnboarding({
        tradeId,
        bio: bio.trim(),
        area: center.name,
        lat: center.lat,
        lng: center.lng,
        rateFrom: rate,
        photoUrl,
        portfolio: portfolio.map((item) => ({ ...item, label: item.label.trim() || "Past work" })),
      });
      setSavedProfile(profile);
      goTo(3);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleVerified = (profile: WorkerMe) => {
    setWorkerProfile(profile);
    toast("ID submitted. We'll review it shortly.", "success");
    router.replace("/worker");
  };

  const handleSkipVerification = () => {
    if (!savedProfile) {
      goTo(2);
      return;
    }
    setWorkerProfile(savedProfile);
    toast("Profile saved. Verify your ID to appear in search.", "info");
    router.replace("/worker");
  };

  const heading = HEADINGS[step];

  return (
    <div>
      <header className="flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top)+1rem)]">
        <Logo href={null} />
        <span className="rounded-full border-2 border-ink bg-card px-2.5 py-1 text-[11px] font-bold shadow-nb-xs">
          Step {step + 1} of 4
        </span>
      </header>

      <main className="px-4 pt-4">
        <div className="flex items-center gap-1.5" aria-hidden>
          {STEP_LABELS.map((label, i) => (
            <div key={label} className="flex flex-1 flex-col items-center gap-1">
              <div
                className={cn(
                  "h-2 w-full rounded-full border-2 border-ink",
                  i < step ? "bg-ink" : i === step ? "bg-zest" : "bg-card"
                )}
              />
              <span
                className={cn(
                  "text-[10px] font-bold uppercase tracking-wide",
                  i === step ? "text-ink" : "text-muted"
                )}
              >
                {label}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-5">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Worker setup</p>
          <h1 className="mt-1 font-display text-2xl uppercase leading-tight tracking-tight">{heading.title}</h1>
          <p className="mt-1.5 text-sm text-ink/70">{heading.sub}</p>
        </div>

        <div className="mt-4">
          {step === 0 && (
            <Card className="space-y-5 p-5">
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
                    No problem — describe what you do in &ldquo;About your work&rdquo; below so customers know what
                    to book you for.
                  </p>
                )}
              </div>

              <Field
                label="Starting rate"
                htmlFor="ob-rate"
                required
                error={errors.rate}
                hint="The lowest price customers can expect. You agree the final price on each job."
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold">₦</span>
                  <Input
                    id="ob-rate"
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

              <Field
                label="About your work"
                htmlFor="ob-bio"
                required
                error={errors.bio}
                hint={`${bio.length}/600 — what you fix, how long you've done it and what makes you reliable.`}
              >
                <Textarea
                  id="ob-bio"
                  value={bio}
                  onChange={(e) => {
                    setBio(e.target.value);
                    setErrors((prev) => ({ ...prev, bio: undefined }));
                  }}
                  placeholder="e.g. Certified plumber with 8 years' experience. I fix leaks, install water heaters and unblock drains across Surulere."
                  rows={4}
                  maxLength={600}
                  invalid={!!errors.bio}
                />
              </Field>

              <div>
                <span className="mb-1.5 block text-sm font-bold">Profile photo</span>
                <ProfilePhotoPicker
                  name={user?.name ?? "Worker"}
                  color={workerProfile?.avatarColor ?? "#ffd23f"}
                  photoUrl={photoUrl}
                  onChange={setPhotoUrl}
                />
              </div>
            </Card>
          )}

          {step === 1 && (
            <Card className="space-y-5 p-5">
              <AreaPicker
                value={area}
                onChange={(v) => {
                  setArea(v);
                  setError(null);
                }}
                geo={geo}
                onGeoChange={setGeo}
                datalistId="ob-area-list"
              />
              <div className="flex items-start gap-2.5 rounded-xl border-2 border-ink bg-paper p-3.5 text-xs leading-relaxed text-ink/75">
                <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
                <span>
                  We never track your location in the background. Your area is only used to match you with nearby
                  jobs — customers see your exact address only after you accept a booking.
                </span>
              </div>
            </Card>
          )}

          {step === 2 && (
            <Card className="p-5">
              <PortfolioEditor items={portfolio} onChange={setPortfolio} />
              <p className="mt-3 text-xs text-muted">
                You can skip this for now — photos can be added later from your profile. Clear, well-lit photos of
                finished jobs work best.
              </p>
            </Card>
          )}

          {step === 3 && (
            <Card className="space-y-4 p-5">
              <div className="flex items-start gap-2.5 rounded-xl border-2 border-ink bg-zest p-3.5 text-xs leading-relaxed text-ink/80">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
                <span>
                  <span className="font-bold">Why verify?</span> Only verified workers appear in customer searches.
                  Your ID is used once for the check, then deleted — we never store your ID number.
                </span>
              </div>

              <VerificationForm onSubmitted={handleVerified} submitLabel="Submit & finish" />

              <div className="flex items-start gap-2 rounded-xl border-2 border-dashed border-ink/30 bg-paper px-3.5 py-3 text-xs text-ink/70">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.5} />
                <span>Verification usually takes a few hours. You&apos;ll be notified as soon as you&apos;re approved.</span>
              </div>

              <Button variant="ghost" fullWidth onClick={handleSkipVerification}>
                Skip for now — I&apos;ll verify later
              </Button>
            </Card>
          )}
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
            {error}
          </div>
        )}

        {step === 0 && (
          <Button
            size="lg"
            fullWidth
            className="mt-4"
            icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}
            onClick={handleStep0Continue}
          >
            Continue
          </Button>
        )}

        {step === 1 && (
          <div className="mt-4 flex items-stretch gap-2.5">
            <Button
              variant="secondary"
              size="lg"
              icon={<ArrowLeft className="h-5 w-5" strokeWidth={2.8} />}
              onClick={() => goTo(0)}
            >
              Back
            </Button>
            <Button
              size="lg"
              className="flex-1"
              icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}
              onClick={handleAreaContinue}
            >
              Continue
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="mt-4 flex items-stretch gap-2.5">
            <Button
              variant="secondary"
              size="lg"
              disabled={saving}
              icon={<ArrowLeft className="h-5 w-5" strokeWidth={2.8} />}
              onClick={() => goTo(1)}
            >
              Back
            </Button>
            <Button
              size="lg"
              className="flex-1"
              loading={saving}
              icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}
              onClick={handleSaveAndContinue}
            >
              {saving ? "Saving…" : "Continue to verification"}
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
