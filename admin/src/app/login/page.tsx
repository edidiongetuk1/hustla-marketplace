"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Mail } from "lucide-react";
import { adminApi, errorMessage, getAdminToken, setAdminToken } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

const DEMO_HINT = process.env.NEXT_PUBLIC_DEMO_HINT === "1";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Someone with a still-valid session landing on /login goes straight to the dashboard.
  useEffect(() => {
    if (getAdminToken()) router.replace("/");
  }, [router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = email.trim();
    if (!trimmed || !password) {
      setError("Enter your email and password.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await adminApi.login(trimmed, password);
      setAdminToken(result.token);
      router.replace("/");
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-dots flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md animate-rise">
        <div className="mb-6 flex items-center justify-center gap-3">
          <span className="grid h-14 w-14 place-items-center rounded-2xl border-2 border-ink bg-zest font-display text-2xl shadow-nb">
            H
          </span>
          <div className="leading-none">
            <p className="font-display text-2xl tracking-wide">HUSTLA</p>
            <p className="mt-1.5 inline-block rounded-full border-2 border-ink bg-ink px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-zest">
              Admin back office
            </p>
          </div>
        </div>

        <div className="rounded-2xl border-2 border-ink bg-card p-6 shadow-nb-lg sm:p-7">
          <div className="mb-5">
            <h1 className="font-display text-xl sm:text-2xl">Sign in</h1>
            <p className="mt-1 text-sm text-muted">
              Staff only. Use the admin account configured on the backend — not your Hustla phone number.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <Field label="Work email" htmlFor="admin-email" required>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="admin@hustla.ng"
                  className="pl-11"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  invalid={!!error}
                />
              </div>
            </Field>

            <Field label="Password" htmlFor="admin-password" required>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  id="admin-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="pl-11"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  invalid={!!error}
                />
              </div>
            </Field>

            {error && (
              <div
                role="alert"
                className="rounded-xl border-2 border-ink bg-danger-soft px-4 py-3 text-sm font-bold text-ink"
              >
                {error}
              </div>
            )}

            <Button type="submit" size="lg" fullWidth loading={submitting} icon={<KeyRound className="h-4 w-4" />}>
              {submitting ? "Signing in…" : "Sign in to admin"}
            </Button>
          </form>
        </div>

        {DEMO_HINT && (
          <div className="mt-5 rounded-2xl border-2 border-dashed border-ink bg-sun/70 px-5 py-4 text-sm shadow-nb-sm">
            <p className="font-bold">Local development login</p>
            <p className="mt-1 text-ink/80">
              <span className="font-bold">admin@hustla.ng</span> / <span className="font-bold">hustla-admin</span>
            </p>
            <p className="mt-1 text-xs text-ink/70">
              Set on the backend with ADMIN_EMAIL and ADMIN_PASSWORD. Remove the hint by setting NEXT_PUBLIC_DEMO_HINT=0
              for real deployments.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
