"use client";

import { useEffect, useState } from "react";
import { Check, Landmark } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { api, errorMessage } from "@/lib/api";
import type { BankOption, WorkerMe } from "@/lib/types";

export function PayoutCard({ profile }: { profile: WorkerMe }) {
  const { setWorkerProfile } = useAuth();
  const { toast } = useToast();

  const [banks, setBanks] = useState<BankOption[] | null>(null);
  const [banksError, setBanksError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [editing, setEditing] = useState(profile.payout == null);
  const [bankCode, setBankCode] = useState(profile.payout?.bankCode ?? "");
  const [accountNumber, setAccountNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) return;
    let cancelled = false;
    api.workers
      .banks()
      .then((list) => {
        if (!cancelled) setBanks(list);
      })
      .catch((err) => {
        if (!cancelled) setBanksError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [editing, loadAttempt]);

  const retryBanks = () => {
    setBanks(null);
    setBanksError(null);
    setLoadAttempt((n) => n + 1);
  };

  const startEditing = () => {
    setBankCode(profile.payout?.bankCode ?? "");
    setAccountNumber("");
    setError(null);
    setBanksError(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setBankCode(profile.payout?.bankCode ?? "");
    setAccountNumber("");
    setError(null);
    setEditing(false);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!bankCode) {
      setError("Choose your bank.");
      return;
    }
    if (!/^\d{10}$/.test(accountNumber)) {
      setError("Enter your 10-digit bank account number.");
      return;
    }
    setSaving(true);
    try {
      const updated = await api.workers.savePayout({ bankCode, accountNumber });
      setWorkerProfile(updated);
      setAccountNumber("");
      setEditing(false);
      toast("Payout account saved. Your earnings will be paid there automatically.", "success");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card id="payout" className="scroll-mt-4 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-zest shadow-nb-xs">
          <Landmark className="h-5 w-5" strokeWidth={2.5} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg uppercase tracking-tight">Payout account</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Customers pay through Hustla. Each paid job is split automatically — your share goes to this account,
            Hustla keeps a 10% service fee.
          </p>
        </div>
      </div>

      {profile.payout && !editing ? (
        <div className="mt-4 rounded-xl border-2 border-ink bg-card p-4 shadow-nb-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-bold leading-tight">{profile.payout.bankName}</div>
              <div className="mt-1 font-mono text-sm font-bold tracking-wide">
                {profile.payout.accountNumberMasked}
              </div>
              <div className="mt-0.5 truncate text-xs font-semibold text-muted">{profile.payout.accountName}</div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-ink bg-zest px-2 py-0.5 text-[11px] font-bold shadow-nb-xs">
              <Check className="h-3 w-3" strokeWidth={3} />
              {profile.payout.ready ? "Auto payout on" : "Setting up"}
            </span>
          </div>
          <button
            type="button"
            onClick={startEditing}
            className="mt-3 text-xs font-bold underline underline-offset-2"
          >
            Change payout account
          </button>
        </div>
      ) : (
        <form onSubmit={handleSave} className="mt-4 space-y-4" noValidate>
          <Field label="Bank" htmlFor="payout-bank" required hint="Where you want your earnings paid.">
            <Select
              id="payout-bank"
              value={bankCode}
              disabled={!banks}
              onChange={(e) => {
                setBankCode(e.target.value);
                setError(null);
              }}
            >
              <option value="">
                {banks ? "Choose your bank" : banksError ? "Banks unavailable" : "Loading banks…"}
              </option>
              {(banks ?? []).map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </Select>
          </Field>

          {banksError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-2.5 text-xs font-bold"
            >
              <span>{banksError}</span>
              <button type="button" onClick={retryBanks} className="shrink-0 underline underline-offset-2">
                Try again
              </button>
            </div>
          )}

          <Field
            label="Account number"
            htmlFor="payout-account"
            required
            hint="Your 10-digit account number. We check it with your bank before saving."
          >
            <Input
              id="payout-account"
              value={accountNumber}
              onChange={(e) => {
                setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10));
                setError(null);
              }}
              placeholder="e.g. 0123456789"
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
            />
          </Field>

          {error && (
            <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
              {error}
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={saving}
            icon={<Check className="h-5 w-5" strokeWidth={3} />}
          >
            {saving ? "Verifying account…" : profile.payout ? "Update payout account" : "Save payout account"}
          </Button>

          {profile.payout && (
            <Button type="button" variant="ghost" fullWidth onClick={cancelEditing}>
              Cancel
            </Button>
          )}
        </form>
      )}
    </Card>
  );
}
