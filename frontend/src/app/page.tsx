"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Briefcase,
  CalendarCheck,
  Check,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  UserRound,
} from "lucide-react";
import { Logo } from "@/components/brand";
import { TradeTile } from "@/components/trade-icon";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { api, errorMessage } from "@/lib/api";
import { AREAS } from "@/lib/areas";
import { cn, isValidNgPhone } from "@/lib/format";
import { TRADES } from "@/lib/trades";
import type { Role } from "@/lib/types";

const PROBLEMS = [
  {
    n: "01",
    product: "Hustla Find",
    color: "bg-sky-300",
    title: "Something breaks. You need someone today.",
    body: "Workers listed by skill, distance and availability — not by who you happen to know. Pick a trade, share your area, see who can come.",
    icon: MapPin,
  },
  {
    n: "02",
    product: "Hustla Verify",
    color: "bg-zest",
    title: "You need to know who is coming in.",
    body: "Every listed worker passes an ID check before getting the Verified badge, and ratings only come from real completed bookings.",
    icon: ShieldCheck,
  },
  {
    n: "03",
    product: "Hustla Profile",
    color: "bg-blush",
    title: "Good work should speak for you.",
    body: "Every completed job and rating builds the worker's profile automatically — a portable record that grows with each job.",
    icon: BadgeCheck,
  },
];

const STEPS = [
  {
    icon: Sparkles,
    title: "Pick a trade",
    body: "Plumber, electrician, tailor, mechanic — whatever you need.",
    color: "bg-sun",
  },
  {
    icon: MapPin,
    title: "Share your area",
    body: "Type your area or use GPS. See verified workers sorted by distance, rating and availability.",
    color: "bg-zest",
  },
  {
    icon: CalendarCheck,
    title: "Book a time",
    body: "Describe the job and propose a time. The worker accepts, declines or suggests a price.",
    color: "bg-sky-300",
  },
  {
    icon: Banknote,
    title: "Pay & rate",
    body: "Pay securely through Paystack or Flutterwave when the job is done, then rate each other.",
    color: "bg-blush",
  },
];

function CheckItem({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        className={cn(
          "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 border-ink",
          dark ? "bg-zest text-ink" : "bg-zest text-ink"
        )}
      >
        <Check className="h-3 w-3" strokeWidth={3.2} />
      </span>
      <span className={dark ? "text-paper/90" : "text-ink/80"}>{children}</span>
    </li>
  );
}

export default function LandingPage() {
  const [role, setRole] = useState<Role>("CUSTOMER");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [tradeId, setTradeId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ position: number } | null>(null);

  const goToWaitlist = (nextRole?: Role) => {
    if (nextRole) setRole(nextRole);
    document.getElementById("waitlist")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Please tell us your name.");
      return;
    }
    if (!isValidNgPhone(phone)) {
      setError("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
      return;
    }
    if (role === "WORKER" && !tradeId) {
      setError("Choose the trade you work in.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.waitlist.join({
        name: name.trim(),
        phone,
        role,
        area: area.trim() || undefined,
        tradeId: tradeId || undefined,
      });
      setResult({ position: res.position });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-paper">
      {/* NAV */}
      <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm font-bold md:flex">
            <a href="#how" className="hover:underline hover:decoration-2 hover:underline-offset-4">
              How it works
            </a>
            <a href="#trades" className="hover:underline hover:decoration-2 hover:underline-offset-4">
              Trades
            </a>
            <a href="#workers" className="hover:underline hover:decoration-2 hover:underline-offset-4">
              For workers
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login">
              <Button variant="secondary" size="sm">
                Log in
              </Button>
            </Link>
            <Button size="sm" className="hidden sm:inline-flex" onClick={() => goToWaitlist()}>
              Join waitlist
            </Button>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="relative overflow-hidden border-b-2 border-ink bg-grid">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-zest/70 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-blush/50 blur-2xl" />
        <div className="relative mx-auto grid grid-cols-1 max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.1fr_0.9fr] lg:gap-8 lg:pb-24">
          <div>
            <div className="inline-flex rotate-[-2deg] items-center gap-2 rounded-full border-2 border-ink bg-card px-3 py-1.5 text-xs font-bold uppercase tracking-wide shadow-nb-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-flame opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-flame" />
              </span>
              Launching soon in Nigeria
            </div>
            <h1 className="mt-6 font-display text-[2.75rem] uppercase leading-[0.95] tracking-tight sm:text-6xl lg:text-[4.4rem]">
              Who do you
              <br />
              need,
              <span className="relative ml-3 inline-block">
                <span className="relative z-10">today?</span>
                <span className="absolute inset-x-[-4px] bottom-1 z-0 h-[42%] -rotate-1 bg-zest" />
              </span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink/75">
              Hustla connects you with skilled workers near you — plumbers, electricians,
              tailors, mechanics and more. <span className="font-bold text-ink">Verified</span>,
              rated after real jobs, and ready to book in minutes.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button size="lg" onClick={() => goToWaitlist("CUSTOMER")} icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}>
                Find a worker
              </Button>
              <Button size="lg" variant="dark" onClick={() => goToWaitlist("WORKER")} icon={<Briefcase className="h-5 w-5" strokeWidth={2.6} />}>
                I want work
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-bold text-ink/70">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-ink" strokeWidth={2.6} /> ID-checked workers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Banknote className="h-4 w-4 text-ink" strokeWidth={2.6} /> Paystack or Flutterwave payments
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-ink" strokeWidth={2.6} /> Book in under 5 minutes
              </span>
            </div>
          </div>

          {/* HERO VISUAL */}
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -left-6 top-10 z-20 hidden -rotate-[8deg] rounded-xl border-2 border-ink bg-sun px-3 py-1.5 font-display text-xs uppercase shadow-nb-sm sm:block">
              ID checked ✓
            </div>
            <div className="absolute -right-5 bottom-16 z-20 hidden rotate-[6deg] rounded-xl border-2 border-ink bg-blush px-3 py-1.5 font-display text-xs uppercase shadow-nb-sm sm:block">
              Rated after jobs ★
            </div>
            <div className="rotate-[2deg] rounded-[2.2rem] border-2 border-ink bg-card p-3 shadow-nb-lg">
              <div className="rounded-[1.6rem] border-2 border-ink bg-paper p-4">
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm uppercase tracking-tight">Plumbers near you</span>
                  <span className="rounded-lg border-2 border-ink bg-zest px-2 py-0.5 text-[10px] font-bold uppercase shadow-nb-xs">
                    Map
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-muted">
                  <MapPin className="h-3.5 w-3.5" strokeWidth={2.6} /> Calabar, Cross River
                </div>

                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-card p-3 shadow-nb-sm">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-zest font-display text-base shadow-nb-xs">
                      EO
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold leading-tight">Emeka Okafor</span>
                        <BadgeCheck className="h-4 w-4 shrink-0" strokeWidth={2.6} />
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-muted">
                        <Star className="h-3.5 w-3.5 fill-sun text-ink" strokeWidth={2.4} /> 4.9
                        <span>·</span> 1.8 km
                      </div>
                      <div className="mt-0.5 text-xs font-bold">From ₦8,000</div>
                    </div>
                    <span className="rounded-lg border-2 border-ink bg-ink px-2.5 py-1.5 text-[11px] font-bold text-paper">
                      View
                    </span>
                  </div>

                  <div className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-card p-3 shadow-nb-sm">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-sun font-display text-base shadow-nb-xs">
                      PI
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold leading-tight">Peter Idowu</span>
                        <BadgeCheck className="h-4 w-4 shrink-0" strokeWidth={2.6} />
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-muted">
                        <span className="rounded bg-zest px-1 py-px text-[9px] font-bold uppercase text-ink">New</span>
                        <span>·</span> 2.6 km
                      </div>
                      <div className="mt-0.5 text-xs font-bold">From ₦6,000</div>
                    </div>
                    <span className="rounded-lg border-2 border-ink bg-zest px-2.5 py-1.5 text-[11px] font-bold">
                      View
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-xl border-2 border-ink bg-ink px-3 py-2.5 text-xs font-bold text-paper">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-zest" strokeWidth={2.6} /> Only verified workers
                  </span>
                  <span className="font-display uppercase text-zest">Hustla</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MARQUEE */}
      <div className="overflow-hidden border-b-2 border-ink bg-ink py-3">
        <div className="flex w-max animate-marquee gap-8 whitespace-nowrap font-display text-sm uppercase tracking-wider text-zest">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex gap-8" aria-hidden={dup === 1}>
              {TRADES.map((trade) => (
                <span key={`${dup}-${trade.id}`} className="inline-flex items-center gap-8">
                  {trade.plural} <span className="text-paper/40">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* PROBLEM / PRODUCTS */}
      <section className="border-b-2 border-ink bg-paper py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="font-display text-xs uppercase tracking-[0.2em] text-muted">One platform, three jobs</span>
            <h2 className="mt-3 font-display text-3xl uppercase leading-[1.02] tracking-tight sm:text-5xl">
              Hiring shouldn&apos;t depend on <span className="underline decoration-flame decoration-[5px] underline-offset-4">who you know</span>.
            </h2>
            <p className="mt-4 text-lg text-ink/70">
              Today it&apos;s word of mouth: slow, unreliable and impossible to check. Hustla
              fixes the whole chain — find, verify, book, pay, rate.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {PROBLEMS.map((item, i) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.product}
                  className={cn(
                    "relative rounded-2xl border-2 border-ink bg-card p-6 shadow-nb transition-transform hover:-translate-y-1",
                    i === 1 && "md:-translate-y-3 md:hover:-translate-y-4"
                  )}
                >
                  <div className="flex items-start justify-between">
                    <div className={cn("grid h-12 w-12 place-items-center rounded-xl border-2 border-ink shadow-nb-sm", item.color)}>
                      <Icon className="h-6 w-6" strokeWidth={2.4} />
                    </div>
                    <span className="font-display text-3xl text-ink/15">{item.n}</span>
                  </div>
                  <h3 className="mt-5 font-display text-xl uppercase tracking-tight">{item.product}</h3>
                  <p className="mt-1 font-bold">{item.title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-ink/70">{item.body}</p>
                </article>
              );
            })}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink/30 bg-card/60 px-5 py-4 text-center text-sm font-bold">
            {["Search", "Verify", "Book", "Rate", "Profile grows"].map((word, i, arr) => (
              <span key={word} className="inline-flex items-center gap-2">
                <span className={cn("rounded-lg border-2 border-ink px-3 py-1", i === arr.length - 1 ? "bg-zest" : "bg-paper")}>
                  {word}
                </span>
                {i < arr.length - 1 && <ArrowRight className="h-4 w-4" strokeWidth={2.8} />}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="border-b-2 border-ink bg-zest py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="font-display text-xs uppercase tracking-[0.2em] text-ink/60">How it works</span>
              <h2 className="mt-3 font-display text-3xl uppercase leading-[1.02] tracking-tight sm:text-5xl">
                From broken to booked in minutes.
              </h2>
            </div>
            <div className="rounded-xl border-2 border-ink bg-card px-4 py-2 text-sm font-bold shadow-nb-sm">
              No app store. Works right in your browser.
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <article key={step.title} className="rounded-2xl border-2 border-ink bg-card p-5 shadow-nb">
                  <div className="flex items-center justify-between">
                    <div className={cn("grid h-11 w-11 place-items-center rounded-xl border-2 border-ink shadow-nb-sm", step.color)}>
                      <Icon className="h-5 w-5" strokeWidth={2.5} />
                    </div>
                    <span className="font-display text-4xl leading-none text-ink/15">{i + 1}</span>
                  </div>
                  <h3 className="mt-4 font-display text-lg uppercase tracking-tight">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink/70">{step.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* TRADES */}
      <section id="trades" className="border-b-2 border-ink bg-paper py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="font-display text-xs uppercase tracking-[0.2em] text-muted">Trades on Hustla</span>
            <h2 className="mt-3 font-display text-3xl uppercase leading-[1.02] tracking-tight sm:text-5xl">
              The people who keep Nigeria running.
            </h2>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {TRADES.map((trade) => (
              <button
                key={trade.id}
                type="button"
                onClick={() => goToWaitlist("CUSTOMER")}
                className="group flex items-center gap-3 rounded-2xl border-2 border-ink bg-card p-3 text-left shadow-nb-sm transition-transform hover:-translate-y-1 hover:shadow-nb"
              >
                <TradeTile icon={trade.icon} color={trade.color} size="sm" />
                <span className="text-sm font-bold leading-tight">{trade.name}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* FOR WORKERS */}
      <section id="workers" className="border-b-2 border-ink bg-ink py-16 text-paper sm:py-20">
        <div className="mx-auto grid grid-cols-1 max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <span className="font-display text-xs uppercase tracking-[0.2em] text-zest">For skilled workers</span>
            <h2 className="mt-3 font-display text-3xl uppercase leading-[1.02] tracking-tight sm:text-5xl">
              Your work deserves a <span className="text-zest">record</span>.
            </h2>
            <p className="mt-4 max-w-lg text-lg text-paper/75">
              Years of good work shouldn&apos;t disappear when a customer moves away. On Hustla,
              every completed job adds to a profile new customers can actually check.
            </p>
            <ul className="mt-7 space-y-3.5 text-base">
              <CheckItem dark>Free to join. We only take a 10% commission on jobs paid through Hustla.</CheckItem>
              <CheckItem dark>Verified badge after a simple ID check — stand out from the crowd.</CheckItem>
              <CheckItem dark>Past work gallery, ratings and a completed-jobs count that builds itself.</CheckItem>
              <CheckItem dark>You control your availability. Toggle on when you can take jobs.</CheckItem>
            </ul>
            <div className="mt-8">
              <Button size="lg" onClick={() => goToWaitlist("WORKER")} icon={<ArrowRight className="h-5 w-5" strokeWidth={2.8} />}>
                Join as a worker
              </Button>
            </div>
          </div>

          <div className="relative">
            <div className="rotate-[-1.5deg] rounded-2xl border-2 border-zest bg-paper p-5 text-ink shadow-[8px_8px_0_0_#c8f560]">
              <div className="flex items-center gap-3">
                <div className="grid h-14 w-14 place-items-center rounded-xl border-2 border-ink bg-zest font-display text-lg shadow-nb-sm">
                  EO
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-display text-lg uppercase leading-none">Emeka Okafor</span>
                    <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-zest px-2 py-0.5 text-[10px] font-bold uppercase">
                      <BadgeCheck className="h-3 w-3" strokeWidth={2.8} /> Verified
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs font-bold text-muted">
                    <span className="rounded-md border-2 border-ink bg-[#7dd3fc] px-1.5 py-0.5 text-ink">Plumber</span>
                    <span>Surulere, Lagos</span>
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  { k: "4.9★", v: "Rating" },
                  { k: "58", v: "Jobs done" },
                  { k: "2 yrs", v: "Experience" },
                ].map((stat) => (
                  <div key={stat.v} className="rounded-xl border-2 border-ink bg-card px-2 py-2.5 shadow-nb-xs">
                    <div className="font-display text-lg leading-none">{stat.k}</div>
                    <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted">{stat.v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl border-2 border-ink bg-card p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-muted">Recent review</div>
                <div className="mt-1 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="h-3.5 w-3.5 fill-sun text-ink" strokeWidth={2.2} />
                  ))}
                </div>
                <p className="mt-1.5 text-sm font-medium leading-snug">
                  &ldquo;Arrived on time and fixed everything properly. Will book again.&rdquo;
                </p>
              </div>
            </div>
            <div className="absolute -right-2 -top-4 rotate-[7deg] rounded-xl border-2 border-ink bg-flame px-3 py-1.5 font-display text-xs uppercase text-ink shadow-nb-sm">
              Zero upfront cost
            </div>
          </div>
        </div>
      </section>

      {/* WAITLIST */}
      <section id="waitlist" className="scroll-mt-20 border-b-2 border-ink bg-dots py-16 sm:py-20">
        <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <span className="inline-flex rotate-[-2deg] items-center gap-1.5 rounded-lg border-2 border-ink bg-sun px-3 py-1 text-xs font-bold uppercase shadow-nb-sm">
              <Clock className="h-3.5 w-3.5" strokeWidth={2.8} /> Pilot launching soon
            </span>
            <h2 className="mt-5 font-display text-3xl uppercase leading-[1] tracking-tight sm:text-5xl">
              Be first in
              <br />
              your area.
            </h2>
            <p className="mt-4 max-w-md text-lg text-ink/70">
              We&apos;re rolling out across Nigeria with hand-picked, verified workers. Join the
              waitlist and we&apos;ll text you the moment Hustla goes live near you.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm font-semibold">
              <CheckItem>Customers: get matched with verified workers nearby.</CheckItem>
              <CheckItem>Workers: get steady jobs and a profile that proves your work.</CheckItem>
              <CheckItem>No spam — one text when we launch in your area.</CheckItem>
            </ul>
          </div>

          <div className="rounded-3xl border-2 border-ink bg-card p-5 shadow-nb-lg sm:p-7">
            {result ? (
              <div className="py-4 text-center">
                <div className="mx-auto grid h-16 w-16 animate-pop place-items-center rounded-2xl border-2 border-ink bg-zest shadow-nb">
                  <Check className="h-8 w-8" strokeWidth={3} />
                </div>
                <h3 className="mt-5 font-display text-2xl uppercase tracking-tight">You&apos;re on the list!</h3>
                <p className="mt-2 text-ink/70">
                  You&apos;re <span className="font-bold text-ink">#{result.position}</span> in line.
                  We&apos;ll send a text to <span className="font-bold text-ink">{phone}</span> when
                  Hustla goes live in your area.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Button variant="secondary" onClick={() => { setResult(null); setName(""); setPhone(""); setArea(""); setTradeId(""); }}>
                    Add another person
                  </Button>
                  <Link href="/login">
                    <Button variant="dark">Log in to Hustla</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <div>
                  <h3 className="font-display text-xl uppercase tracking-tight">Join the waitlist</h3>
                  <p className="mt-1 text-sm text-muted">Takes less than 30 seconds.</p>
                </div>

                <div>
                  <span className="mb-1.5 block text-sm font-bold">I want to…</span>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { value: "CUSTOMER" as Role, label: "Find help", icon: UserRound },
                        { value: "WORKER" as Role, label: "Offer services", icon: Briefcase },
                      ]
                    ).map((opt) => {
                      const active = role === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setRole(opt.value)}
                          aria-pressed={active}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border-2 border-ink px-3 py-3 text-left text-sm font-bold transition-all",
                            active ? "bg-zest shadow-nb-sm" : "bg-paper hover:bg-sun/40"
                          )}
                        >
                          <opt.icon className="h-4 w-4 shrink-0" strokeWidth={2.6} />
                          <span>{opt.label}</span>
                          {active && <Check className="ml-auto h-4 w-4" strokeWidth={3} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Field label="Full name" htmlFor="wl-name" required>
                  <Input
                    id="wl-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Adaeze Obi"
                    autoComplete="name"
                  />
                </Field>

                <Field label="Phone number" htmlFor="wl-phone" required hint="We'll only text you when Hustla launches near you.">
                  <Input
                    id="wl-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0803 123 4567"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </Field>

                {role === "WORKER" && (
                  <Field label="Your trade" htmlFor="wl-trade" required>
                    <Select id="wl-trade" value={tradeId} onChange={(e) => setTradeId(e.target.value)}>
                      <option value="">Select your trade</option>
                      {TRADES.map((trade) => (
                        <option key={trade.id} value={trade.id}>
                          {trade.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}

                <Field label="Your area" htmlFor="wl-area" optional>
                  <Input
                    id="wl-area"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="e.g. Calabar, Cross River"
                    list="wl-area-list"
                  />
                </Field>
                <datalist id="wl-area-list">
                  {AREAS.map((a) => (
                    <option key={`${a.city}-${a.name}`} value={a.name}>
                      {a.city}
                    </option>
                  ))}
                </datalist>

                {error && (
                  <div role="alert" className="rounded-xl border-2 border-ink bg-danger-soft px-3 py-2.5 text-sm font-bold text-ink">
                    {error}
                  </div>
                )}

                <Button type="submit" size="lg" fullWidth loading={submitting}>
                  {submitting ? "Joining…" : "Join the waitlist"}
                </Button>
                <p className="text-center text-xs text-muted">
                  By joining you agree to our{" "}
                  <Link href="/privacy" className="font-bold text-ink underline underline-offset-2">
                    privacy notice
                  </Link>
                  . We never sell your data.
                </p>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-paper py-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-muted">
              A location-based marketplace connecting people who need work done with skilled
              workers nearby, across Nigeria.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold">
            <a href="#how" className="hover:underline">How it works</a>
            <a href="#workers" className="hover:underline">For workers</a>
            <Link href="/privacy" className="hover:underline">Privacy notice</Link>
            <Link href="/login" className="hover:underline">Log in</Link>
          </div>
        </div>
        <div className="mx-auto mt-8 flex max-w-6xl flex-col gap-2 border-t-2 border-ink/10 px-4 pt-5 text-xs text-muted sm:flex-row sm:justify-between sm:px-6">
          <span>© 2026 Hustla. Nigeria.</span>
          <span className="inline-flex items-center gap-1.5">
            <ThumbsUp className="h-3.5 w-3.5" strokeWidth={2.6} /> Built for Nigerian workers and households.
          </span>
        </div>
      </footer>
    </div>
  );
}
