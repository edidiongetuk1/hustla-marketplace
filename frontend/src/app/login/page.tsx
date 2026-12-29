"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Briefcase, Check, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/components/providers/auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { FullScreenLoader } from "@/components/ui/spinner";
import { api, DEMO_TOOLS, errorMessage } from "@/lib/api";
import { cn, isValidEmail, isValidNgPhone } from "@/lib/format";
import type { AuthSession, Role } from "@/lib/types";

type Mode = "login" | "signup";
type Step = "email" | "otp" | "profile";

const MODES: { value: Mode; label: string }[] = [
  { value: "login", label: "Log in" },
  { value: "signup", label: "Sign up" },
];

const DEMO_ACCOUNTS = [
  { label: "Customer (Ada)", email: "ada@hustla.test" },
  { label: "Worker (Emeka · plumber)", email: "emeka@hustla.test" },
  { label: "Worker (Aisha · tailor)", email: "aisha@hustla.test" },
];

function safeNext(next: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

function isWorkerArea(path: string): boolean {
  return path === "/worker" || path.startsWith("/worker/");
}

function destinationFor(role: Role, nextParam: string | null): string {
  if (role === "WORKER") {
    return nextParam && isWorkerArea(nextParam) ? nextParam : "/worker";
  }
  return nextParam && !isWorkerArea(nextParam) ? nextParam : "/search";
}

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = safeNext(searchParams.get("next"));
  const { user, loading, loginWithSession } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>("login");
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [signupToken, setSignupToken] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (loading || !user) return;
    router.replace(destinationFor(user.role, nextParam));
  }, [loading, user, router, nextParam]);

  if (loading || user) return <FullScreenLoader />;

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setStep("email");
    setCode("");
    setDevCode(null);
    setSignupToken(null);
    setError(null);
    setNotice(null);
  };

  const requestCode = async (rawEmail: string) => {
    setError(null);
    setNotice(null);
    if (!isValidEmail(rawEmail)) {
      setError("Enter a valid email address, e.g. name@example.com.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.auth.requestOtp(rawEmail);
      setDevCode(res.devCode ?? null);
      setCode("");
      setStep("otp");
      window.setTimeout(() => otpRef.current?.focus(), 120);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const finishLogin = async (session: AuthSession) => {
    await loginWithSession(session);
    toast(`Welcome back, ${session.user.name.split(" ")[0]}!`);
    router.replace(destinationFor(session.user.role, nextParam));
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code we sent you.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.auth.verifyOtp(email, code.trim());
      if (res.status === "AUTHENTICATED") {
        if (mode === "signup") {
          setNotice("You already have an account — we've logged you in.");
        }
        await finishLogin(res);
      } else if (mode === "login") {
        setMode("signup");
        setSignupToken(res.signupToken);
        setStep("profile");
        setNotice("No account exists for that email yet. Fill in your details below to create one.");
      } else {
        setSignupToken(res.signupToken);
        setStep("profile");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const completeSignup = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!signupToken) return;
    if (name.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!isValidNgPhone(phone)) {
      setError("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
      return;
    }
    if (!role) {
      setError("Choose whether you want to hire or find work.");
      return;
    }
    setBusy(true);
    try {
      const session = await api.auth.completeSignup({ signupToken, name: name.trim(), phone, role });
      await loginWithSession(session);
      toast(`Welcome to Hustla, ${session.user.name.split(" ")[0]}!`);
      router.replace(role === "WORKER" ? "/worker/onboarding" : destinationFor("CUSTOMER", nextParam));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const steps = mode === "signup" ? ["Email", "Code", "About you"] : ["Email", "Code"];
  const stepIndex = step === "email" ? 0 : step === "otp" ? 1 : 2;

  return (
    <div className="flex min-h-dvh flex-col bg-dots">
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-5 pb-5 pt-[calc(env(safe-area-inset-top)+1.25rem)]">
        <Logo />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-ink/70 hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2.6} /> Home
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-10">
        <div
          role="tablist"
          aria-label="Log in or sign up"
          className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border-2 border-ink bg-card p-1 shadow-nb-sm"
        >
          {MODES.map((opt) => {
            const active = mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(opt.value)}
                className={cn(
                  "rounded-xl px-3 py-2 font-display text-sm uppercase tracking-wide transition-colors",
                  active ? "border-2 border-ink bg-zest text-ink shadow-nb-xs" : "text-muted hover:text-ink"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="mb-5 flex items-center gap-2">
          {steps.map((label, i) => (
            <div key={label} className="flex flex-1 items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border-2 border-ink text-[11px] font-bold",
                  i < stepIndex ? "bg-ink text-paper" : i === stepIndex ? "bg-zest" : "bg-card text-muted"
                )}
              >
                {i < stepIndex ? <Check className="h-3 w-3" strokeWidth={3.2} /> : i + 1}
              </span>
              <span className={cn("text-xs font-bold", i === stepIndex ? "text-ink" : "text-muted")}>{label}</span>
              {i < steps.length - 1 && <span className="h-0.5 flex-1 rounded bg-ink/15" />}
            </div>
          ))}
        </div>

        <div className="rounded-3xl border-2 border-ink bg-card p-5 shadow-nb-lg sm:p-6">
          {step === "email" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void requestCode(email);
              }}
              className="space-y-5"
              noValidate
            >
              <div>
                <div className="grid h-12 w-12 place-items-center rounded-xl border-2 border-ink bg-zest shadow-nb-sm">
                  <Mail className="h-6 w-6" strokeWidth={2.4} />
                </div>
                <h1 className="mt-4 font-display text-2xl uppercase tracking-tight">
                  {mode === "login" ? "Welcome back" : "Create your account"}
                </h1>
                <p className="mt-1.5 text-sm text-ink/70">
                  {mode === "login"
                    ? "Enter your email and we'll send you a 6-digit code to log in. No passwords needed."
                    : "Enter your email and we'll send you a 6-digit code to confirm it's you."}
                </p>
              </div>

              {notice && (
                <div className="rounded-xl border-2 border-ink bg-sun px-3 py-2.5 text-xs font-bold leading-relaxed">
                  {notice}
                </div>
              )}

              <Field label="Email address" htmlFor="login-email" required error={error}>
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  inputMode="email"
                  autoComplete="email"
                  autoFocus
                  invalid={!!error}
                />
              </Field>

              <Button type="submit" size="lg" fullWidth loading={busy}>
                {busy ? "Sending code…" : "Send code"}
              </Button>

              <p className="text-center text-xs text-muted">
                {mode === "login" ? (
                  <>
                    New to Hustla?{" "}
                    <button
                      type="button"
                      onClick={() => switchMode("signup")}
                      className="font-bold text-ink underline underline-offset-2"
                    >
                      Sign up instead
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="font-bold text-ink underline underline-offset-2"
                    >
                      Log in instead
                    </button>
                  </>
                )}
              </p>

              <p className="text-center text-xs text-muted">
                By continuing you agree to our{" "}
                <Link href="/privacy" className="font-bold text-ink underline underline-offset-2">
                  privacy notice
                </Link>
                .
              </p>

              {DEMO_TOOLS && (
                <div className="rounded-xl border-2 border-dashed border-ink/30 bg-paper p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Demo mode · test accounts</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => setEmail(acc.email)}
                        className="rounded-lg border-2 border-ink bg-card px-2 py-1 text-[11px] font-bold shadow-nb-xs transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                      >
                        {acc.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-muted">
                    Any email works — new emails will be asked to create an account. Test code is{" "}
                    <span className="font-bold text-ink">123456</span>.
                  </p>
                </div>
              )}
            </form>
          )}

          {step === "otp" && (
            <form onSubmit={verifyCode} className="space-y-5" noValidate>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-ink/70 hover:text-ink"
                >
                  <ArrowLeft className="h-4 w-4" strokeWidth={2.6} /> Change email
                </button>
                <h1 className="mt-4 font-display text-2xl uppercase tracking-tight">Enter your code</h1>
                <p className="mt-1.5 text-sm text-ink/70">
                  We sent a 6-digit code to <span className="font-bold text-ink">{email.trim()}</span>.
                </p>
              </div>

              {devCode && (
                <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-sun px-3 py-2.5 shadow-nb-sm">
                  <div className="text-sm">
                    <div className="text-[10px] font-bold uppercase tracking-wide">Demo mode · your code</div>
                    <div className="font-display text-xl tracking-[0.3em]">{devCode}</div>
                  </div>
                  <Button size="sm" variant="dark" onClick={() => setCode(devCode)}>
                    Use code
                  </Button>
                </div>
              )}

              <Field label="6-digit code" htmlFor="login-otp" required error={error}>
                <Input
                  id="login-otp"
                  ref={otpRef}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
                  placeholder="••••••"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className="text-center font-display text-2xl tracking-[0.45em]"
                  invalid={!!error}
                />
              </Field>

              {notice && <p className="text-sm font-bold text-ink">{notice}</p>}

              <Button type="submit" size="lg" fullWidth loading={busy}>
                {busy ? "Verifying…" : "Verify & continue"}
              </Button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setNotice("A new code is on its way.");
                  void requestCode(email);
                }}
                className="w-full text-center text-sm font-bold text-ink/70 underline underline-offset-2 hover:text-ink disabled:opacity-50"
              >
                Didn&apos;t get it? Resend code
              </button>
            </form>
          )}

          {step === "profile" && (
            <form onSubmit={completeSignup} className="space-y-5" noValidate>
              <div>
                <div className="grid h-12 w-12 place-items-center rounded-xl border-2 border-ink bg-blush shadow-nb-sm">
                  <UserRound className="h-6 w-6" strokeWidth={2.4} />
                </div>
                <h1 className="mt-4 font-display text-2xl uppercase tracking-tight">Almost there</h1>
                <p className="mt-1.5 text-sm text-ink/70">
                  Tell us a little about yourself to finish creating your account.
                </p>
              </div>

              {notice && (
                <div className="rounded-xl border-2 border-ink bg-sun px-3 py-2.5 text-xs font-bold leading-relaxed">
                  {notice}
                </div>
              )}

              <Field label="Full name" htmlFor="signup-name" required>
                <Input
                  id="signup-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Adaeze Obi"
                  autoComplete="name"
                  autoFocus
                />
              </Field>

              <Field
                label="Phone number"
                htmlFor="signup-phone"
                required
                hint="We only share it with a worker after they accept your booking."
              >
                <Input
                  id="signup-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0803 123 4567"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </Field>

              {error && (
                <p className="text-xs font-bold text-danger" role="alert">
                  {error}
                </p>
              )}

              <div>
                <span className="mb-1.5 block text-sm font-bold">
                  I&apos;m here to<span className="text-danger"> *</span>
                </span>
                <div className="grid gap-3">
                  {[
                    {
                      value: "CUSTOMER" as Role,
                      title: "Hire a worker",
                      body: "Find and book verified workers near me.",
                      icon: UserRound,
                      color: "bg-zest",
                    },
                    {
                      value: "WORKER" as Role,
                      title: "Find work",
                      body: "Offer my trade and get booked by customers nearby.",
                      icon: Briefcase,
                      color: "bg-sun",
                    },
                  ].map((opt) => {
                    const active = role === opt.value;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRole(opt.value)}
                        aria-pressed={active}
                        className={cn(
                          "flex items-center gap-3 rounded-2xl border-2 border-ink p-3.5 text-left transition-all",
                          active ? "bg-paper shadow-nb-sm ring-2 ring-zest" : "bg-paper/60 hover:bg-paper"
                        )}
                      >
                        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 border-ink", opt.color)}>
                          <Icon className="h-5 w-5" strokeWidth={2.5} />
                        </span>
                        <span className="flex-1">
                          <span className="block font-bold leading-tight">{opt.title}</span>
                          <span className="mt-0.5 block text-xs text-muted">{opt.body}</span>
                        </span>
                        <span
                          className={cn(
                            "grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 border-ink",
                            active ? "bg-zest" : "bg-card"
                          )}
                        >
                          {active && <Check className="h-3 w-3" strokeWidth={3.4} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Button type="submit" size="lg" fullWidth loading={busy} icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}>
                {busy ? "Creating account…" : "Create my account"}
              </Button>
            </form>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-xs font-semibold text-muted">
          <ShieldCheck className="h-4 w-4" strokeWidth={2.4} /> Your email is only used for login and booking updates.
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <LoginInner />
    </Suspense>
  );
}
