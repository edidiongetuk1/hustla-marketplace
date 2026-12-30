"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarDays, Clock, Info, LocateFixed, MapPin, Send, ShieldCheck } from "lucide-react";
import { LocationPicker } from "@/components/map/location-picker-loader";
import { useToast } from "@/components/providers/toast-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Textarea } from "@/components/ui/form";
import { TopBar } from "@/components/ui/top-bar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { api, errorMessage } from "@/lib/api";
import { findArea } from "@/lib/areas";
import { formatNaira, todayIso } from "@/lib/format";
import type { WorkerProfile } from "@/lib/types";

interface FormErrors {
  description?: string;
  address?: string;
  date?: string;
  time?: string;
  budget?: string;
}

export function BookingFormView({ workerId }: { workerId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [worker, setWorker] = useState<WorkerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [area, setArea] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("10:00");
  const [budget, setBudget] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.workers
      .get(workerId)
      .then((res) => {
        if (cancelled) return;
        setWorker(res);
        setArea(res.area);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workerId]);

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (description.trim().length < 10) next.description = "Describe the job in at least 10 characters.";
    if (description.trim().length > 800) next.description = "Keep it under 800 characters.";
    if (address.trim().length < 5) next.address = "Enter the full address where the work is needed.";
    if (!date) next.date = "Choose a date.";
    else if (date < todayIso()) next.date = "Choose today or a later date.";
    if (!/^\d{2}:\d{2}$/.test(time)) next.time = "Choose a time.";
    if (budget.trim() !== "") {
      const value = Number(budget.replace(/[^\d.]/g, ""));
      if (!Number.isFinite(value) || value < 500) next.budget = "Enter at least ₦500, or leave it blank.";
    }
    return next;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const budgetValue = budget.trim() === "" ? null : Math.round(Number(budget.replace(/[^\d.]/g, "")));
      const jobArea = area.trim() || worker?.area || "";
      const areaEntry = findArea(jobArea);
      const destination = pin ?? (areaEntry ? { lat: areaEntry.lat, lng: areaEntry.lng } : null);
      const booking = await api.bookings.create({
        workerId,
        description: description.trim(),
        address: address.trim(),
        area: jobArea,
        lat: destination ? destination.lat : null,
        lng: destination ? destination.lng : null,
        scheduledDate: date,
        scheduledTime: time,
        budget: budgetValue,
      });
      toast("Request sent! We'll let you know when the worker responds.", "success");
      router.replace(`/bookings/${booking.id}`);
    } catch (err) {
      setSubmitError(errorMessage(err));
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div>
        <TopBar title="Book a worker" />
        <div className="space-y-4 px-4 pt-5">
          <div className="h-24 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
          <div className="h-64 animate-pulse-soft rounded-2xl border-2 border-ink bg-card shadow-nb" />
        </div>
      </div>
    );
  }

  if (loadError || !worker) {
    return (
      <div>
        <TopBar title="Book a worker" />
        <div className="px-4 pt-6">
          <EmptyState
            icon={<AlertCircle className="h-6 w-6" strokeWidth={2.5} />}
            title="Can't book this worker"
            description={loadError ?? "This worker is no longer available."}
            action={
              <Link href="/search">
                <Button>Back to search</Button>
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const firstName = worker.name.split(" ")[0];
  const today = todayIso();
  const areaEntry = findArea(area.trim() || worker.area);
  const areaCenter = areaEntry ? { lat: areaEntry.lat, lng: areaEntry.lng } : null;

  const locateMe = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast("Location isn't available on this device. Tap the map to place the pin instead.", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
        toast("Pin moved to your current location.", "success");
      },
      () => {
        setLocating(false);
        toast("Couldn't get your location. Tap the map to place the pin instead.", "error");
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
    );
  };

  return (
    <div>
      <TopBar title={`Book ${firstName}`} subtitle={`${worker.tradeName} · ${worker.area}`} backHref={`/workers/${worker.id}`} />

      <form onSubmit={handleSubmit} className="px-4 pt-4 xl:px-8" noValidate>
        <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <div className="space-y-4">
        <Card className="flex items-center gap-3 bg-zest p-3.5">
          <Avatar name={worker.name} color={worker.avatarColor} photoUrl={worker.photoUrl} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-bold leading-tight">{worker.name}</span>
              {worker.verified && <VerifiedBadge size="sm" />}
            </div>
            <div className="mt-0.5 text-xs font-semibold text-ink/70">
              {worker.tradeName} · From {formatNaira(worker.rateFrom)}
            </div>
          </div>
        </Card>

        <Card className="space-y-5 p-5">
          <Field
            label="Describe the job"
            htmlFor="job-description"
            required
            error={errors.description}
            hint={`${description.length}/800 — what is broken, what you need done, any useful details.`}
          >
            <Textarea
              id="job-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`e.g. Kitchen sink pipe is leaking under the cabinet. Water pools on the floor whenever the tap runs.`}
              maxLength={800}
              rows={4}
              invalid={!!errors.description}
            />
          </Field>

          <Field
            label="Address"
            htmlFor="job-address"
            required
            error={errors.address}
            hint="Shared with the worker only after they accept your request."
          >
            <Textarea
              id="job-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House number, street, landmark"
              rows={2}
              className="min-h-[76px]"
              invalid={!!errors.address}
            />
          </Field>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold">
                Pin the exact spot <span className="font-semibold text-muted">(optional)</span>
              </span>
            </div>
            {areaCenter && <LocationPicker center={areaCenter} value={pin} onChange={setPin} />}
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={locating}
                icon={<LocateFixed className="h-3.5 w-3.5" strokeWidth={2.6} />}
                onClick={locateMe}
              >
                {locating ? "Locating…" : "Use my current location"}
              </Button>
              {pin && (
                <button
                  type="button"
                  onClick={() => setPin(null)}
                  className="text-xs font-bold underline underline-offset-2"
                >
                  Reset to area centre
                </button>
              )}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Tap the map or drag the pin to your gate. The worker only sees this pin after accepting your booking
              — and can get directions to it inside Hustla.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" htmlFor="job-date" required error={errors.date}>
              <div className="relative">
                <Input
                  id="job-date"
                  type="date"
                  min={today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  invalid={!!errors.date}
                />
              </div>
            </Field>
            <Field label="Time" htmlFor="job-time" required error={errors.time}>
              <Input
                id="job-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                invalid={!!errors.time}
              />
            </Field>
          </div>

          <Field
            label="Your budget"
            htmlFor="job-budget"
            optional
            error={errors.budget}
            hint="Leave blank if you'd rather let the worker quote."
          >
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold">₦</span>
              <Input
                id="job-budget"
                value={budget}
                onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="e.g. 8000"
                inputMode="numeric"
                className="pl-8"
                invalid={!!errors.budget}
              />
            </div>
          </Field>
        </Card>
          </div>

          <div className="space-y-4 xl:sticky xl:top-24">
        <div className="space-y-2.5 rounded-2xl border-2 border-ink bg-paper p-4">
          <div className="flex items-start gap-2.5 text-sm">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
            <span>
              <span className="font-bold">You pay after the job is done.</span> {firstName} accepts or
              suggests a price first. You only pay through Paystack once the work is completed.
            </span>
          </div>
          <div className="flex items-start gap-2.5 text-sm">
            <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
            <span>
              <span className="font-bold">Free to request.</span> No payment is taken now, and you can
              cancel before the job starts.
            </span>
          </div>
        </div>

        {submitError && (
          <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
            {submitError}
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          icon={<Send className="h-5 w-5" strokeWidth={2.6} />}
        >
          {submitting ? "Sending request…" : "Send request"}
        </Button>

        <div className="flex items-center justify-center gap-4 pb-2 text-[11px] font-semibold text-muted">
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5" strokeWidth={2.4} /> {worker.available ? "Available now" : "Currently busy"}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" strokeWidth={2.4} /> {worker.area}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" strokeWidth={2.4} /> Reply usually same day
          </span>
        </div>
          </div>
        </div>
      </form>
    </div>
  );
}
