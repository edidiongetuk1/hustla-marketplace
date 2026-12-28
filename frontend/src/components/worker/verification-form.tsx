"use client";

import { useRef, useState } from "react";
import { FileCheck2, ImagePlus, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { prepareImage } from "@/lib/image";
import type { IdType, WorkerMe } from "@/lib/types";

const ID_OPTIONS: { value: IdType; label: string }[] = [
  { value: "NIN", label: "NIN" },
  { value: "DRIVERS_LICENSE", label: "Driver's licence" },
  { value: "PASSPORT", label: "Passport" },
  { value: "VOTERS_CARD", label: "Voter's card" },
];

export function VerificationForm({
  onSubmitted,
  submitLabel = "Submit for verification",
}: {
  onSubmitted: (profile: WorkerMe) => void;
  submitLabel?: string;
}) {
  const [idType, setIdType] = useState<IdType>("NIN");
  const [idNumber, setIdNumber] = useState("");
  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setDocBusy(true);
    try {
      const prepared = await prepareImage(file, { maxDim: 1280, quality: 0.8 });
      const res = await api.uploads.image(prepared, "id");
      setDocUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload that photo. Try another one.");
    } finally {
      setDocBusy(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const cleaned = idNumber.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9]{6,20}$/.test(cleaned)) {
      setError("Enter a valid ID number (6–20 letters or digits).");
      return;
    }
    if (!docUrl) {
      setError("Upload a clear photo of your ID document.");
      return;
    }
    if (!consent) {
      setError("Tick the consent box so we can verify your ID.");
      return;
    }
    setBusy(true);
    try {
      const profile = await api.workers.submitVerification({ idType, idNumber: cleaned, documentUrl: docUrl });
      // Privacy: raw ID details are never kept in the client after submission.
      setIdNumber("");
      setDocUrl(null);
      setConsent(false);
      onSubmitted(profile);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <span className="mb-1.5 block text-sm font-bold">
          ID type<span className="text-danger"> *</span>
        </span>
        <div className="grid grid-cols-2 gap-2">
          {ID_OPTIONS.map((opt) => {
            const active = idType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setIdType(opt.value);
                  setError(null);
                }}
                aria-pressed={active}
                className={cn(
                  "rounded-xl border-2 border-ink px-3 py-2.5 text-sm font-bold transition-all",
                  active ? "bg-zest shadow-nb-sm" : "bg-card hover:bg-paper"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <Field
        label="ID number"
        htmlFor="verify-id-number"
        required
        hint="Used only to check your identity. The number itself is never saved."
      >
        <Input
          id="verify-id-number"
          value={idNumber}
          onChange={(e) => {
            setIdNumber(e.target.value.toUpperCase());
            setError(null);
          }}
          placeholder="e.g. 12345678901"
          maxLength={24}
          autoComplete="off"
          autoCapitalize="characters"
        />
      </Field>

      <div>
        <span className="mb-1.5 block text-sm font-bold">
          Photo of your ID<span className="text-danger"> *</span>
        </span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void handleFile(file);
          }}
        />

        {docUrl ? (
          <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-card p-2.5 shadow-nb-sm">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 border-ink bg-paper">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={docUrl} alt="ID document preview" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm font-bold">
                <FileCheck2 className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                Document added
              </div>
              <div className="mt-0.5 text-xs text-muted">Make sure the photo is sharp and unedited.</div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={docBusy}
                className="mt-1 text-xs font-bold underline underline-offset-2 disabled:opacity-50"
              >
                {docBusy ? "Uploading…" : "Replace photo"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDocUrl(null)}
              aria-label="Remove document"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-ink bg-paper shadow-nb-xs transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
            >
              <X className="h-4 w-4" strokeWidth={2.8} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={docBusy}
            className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-ink/50 bg-card px-4 py-5 text-center transition-colors hover:border-ink hover:bg-paper disabled:opacity-60"
          >
            {docBusy ? (
              <span aria-hidden className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
            ) : (
              <ImagePlus className="h-6 w-6" strokeWidth={2.3} />
            )}
            <span className="text-sm font-bold">{docBusy ? "Uploading…" : "Tap to upload a photo"}</span>
            <span className="text-xs text-muted">NIN slip, driver&apos;s licence, passport or voter&apos;s card</span>
          </button>
        )}
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-ink/20 bg-paper p-3 text-xs leading-relaxed text-ink/80">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            setError(null);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-ink"
        />
        <span>
          I confirm this ID belongs to me and agree that Hustla may verify it. My ID photo is deleted after
          verification and my ID number is never stored.
        </span>
      </label>

      {error && (
        <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
          {error}
        </div>
      )}

      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={busy}
        icon={<ShieldCheck className="h-5 w-5" strokeWidth={2.6} />}
      >
        {busy ? "Submitting…" : submitLabel}
      </Button>
    </form>
  );
}
