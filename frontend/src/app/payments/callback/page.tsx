"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FullScreenLoader } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";

function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();
  // Paystack returns `reference`/`trxref`; Flutterwave returns `tx_ref` plus its own `transaction_id`.
  const reference = searchParams.get("reference") || searchParams.get("trxref") || searchParams.get("tx_ref") || "";
  const missingRef = !reference;

  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (loading || started.current || missingRef) return;
    if (!user) {
      const next = `/payments/callback?reference=${encodeURIComponent(reference)}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    started.current = true;
    api.payments
      .verify(reference)
      .then((booking) => router.replace(`/bookings/${booking.id}`))
      .catch((err) => setError(errorMessage(err)));
  }, [loading, user, reference, missingRef, router, attempt]);

  const message = missingRef
    ? "Missing payment reference. If you were charged, contact Hustla support with your bank receipt."
    : error;

  if (message) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-8">
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" strokeWidth={2.5} />}
          title="Payment not confirmed"
          description={message}
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              {!missingRef && (
                <Button
                  onClick={() => {
                    started.current = false;
                    setError(null);
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
              )}
              <Link href="/bookings">
                <Button variant="secondary">Back to bookings</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  return <FullScreenLoader label="Confirming your payment…" />;
}

export default function PaymentCallbackPage() {
  return (
    <Suspense fallback={<FullScreenLoader label="Confirming your payment…" />}>
      <CallbackInner />
    </Suspense>
  );
}
