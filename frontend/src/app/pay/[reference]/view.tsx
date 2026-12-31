"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CreditCard, Lock, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { FullScreenLoader } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import { formatNaira } from "@/lib/format";

export function MockCheckoutView({ reference }: { reference: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const bookingId = searchParams.get("booking");
  const amountRaw = Number(searchParams.get("amount") ?? "");
  const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : null;
  const workerName = searchParams.get("worker") || "your worker";

  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading || user) return;
    const next = bookingId ? `/bookings/${bookingId}` : "/bookings";
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [loading, user, bookingId, router]);

  if (loading || !user) {
    return <FullScreenLoader label="Opening checkout…" />;
  }

  const backHref = bookingId ? `/bookings/${bookingId}` : "/bookings";

  const handlePay = async () => {
    setPaying(true);
    setError(null);
    try {
      const booking = await api.payments.verify(reference);
      toast("Payment successful!", "success");
      router.replace(`/bookings/${booking.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setPaying(false);
    }
  };

  return (
    <div className="min-h-dvh bg-paper">
      <div className="mx-auto w-full max-w-md px-4 py-6">
        <div className="flex items-center justify-between">
          <Logo href={null} />
          <Badge tone="sun">Test mode</Badge>
        </div>

        <Card className="mt-5 overflow-hidden p-0">
          <div className="flex items-center justify-between border-b-2 border-ink bg-ink px-5 py-3.5 text-paper">
            <span className="inline-flex items-center gap-2 font-display text-lg uppercase leading-none tracking-tight">
              <Lock className="h-4 w-4" strokeWidth={2.6} />
              Checkout
            </span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-paper/70">Secure checkout</span>
          </div>

          <div className="p-5">
            <div className="rounded-2xl border-2 border-ink bg-zest p-4 text-center shadow-nb-sm">
              <div className="text-[10px] font-bold uppercase tracking-widest text-ink/70">Amount due</div>
              <div className="mt-1 font-display text-4xl leading-none tracking-tight">
                {amount != null ? formatNaira(amount) : "—"}
              </div>
              <div className="mt-2 text-xs font-semibold text-ink/70">Paying {workerName} on Hustla</div>
            </div>

            <div className="mt-4 space-y-3">
              <Field label="Card number" htmlFor="mock-card">
                <Input id="mock-card" value="4084 0840 8408 4081" readOnly disabled tabIndex={-1} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Expiry" htmlFor="mock-expiry">
                  <Input id="mock-expiry" value="12/30" readOnly disabled tabIndex={-1} />
                </Field>
                <Field label="CVV" htmlFor="mock-cvv">
                  <Input id="mock-cvv" value="123" readOnly disabled tabIndex={-1} />
                </Field>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-xl border-2 border-ink bg-paper px-3.5 py-3 text-xs leading-relaxed text-ink/75">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
              <span>
                <span className="font-bold text-ink">This is a demo checkout.</span> It simulates the payment
                provider so you can test the full flow. No real card is charged and no card details are collected or
                stored.
              </span>
            </div>

            {error && (
              <div role="alert" className="mt-4 rounded-xl border-2 border-ink bg-danger-soft px-3.5 py-3 text-sm font-bold">
                {error}
              </div>
            )}

            <Button
              size="lg"
              fullWidth
              className="mt-5"
              loading={paying}
              icon={<CreditCard className="h-5 w-5" strokeWidth={2.6} />}
              onClick={handlePay}
            >
              {amount != null ? `Pay ${formatNaira(amount)}` : "Pay now"}
            </Button>

            <Link
              href={backHref}
              className="mt-3 flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-bold text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              Cancel and return to booking
            </Link>
          </div>
        </Card>

        <p className="mt-4 text-center text-[11px] font-semibold text-muted">
          Ref: <span className="font-mono">{reference}</span> · Payments processed securely by our payment provider
        </p>
      </div>
    </div>
  );
}
