import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand";

export const metadata: Metadata = {
  title: "Privacy notice",
};

const SECTIONS = [
  {
    title: "Consent and notice",
    body: "You see this plain-language privacy notice before signing up. We only use your information in the ways described here.",
  },
  {
    title: "What we collect",
    body: "We collect only what a booking or a verification needs: your name, email address (used to log in), phone number, the area and address for a booking, job details, ratings, and — for workers — trade, rate, photos of past work, and identity verification results. We store the verification result, not the raw ID number. ID document images are deleted once verification is complete.",
  },
  {
    title: "Location",
    body: "Location is used only for search and bookings, and never tracked in the background. When you tap “Use GPS” we use your current position once to find workers and areas near you. Exact addresses are shared with a worker only after they accept your booking.",
  },
  {
    title: "Payments",
    body: "Card and bank details are handled by our payment provider (Paystack or Flutterwave) and are never stored by Hustla. Hustla only keeps the payment reference and the commission split for each paid job.",
  },
  {
    title: "Security",
    body: "Data is sent over HTTPS, stored encrypted, and protected with row-level access rules. Admin access is limited to the Hustla team members who need it for verification and dispute handling.",
  },
  {
    title: "Your rights",
    body: "You can view, correct or delete your personal data at any time. Contact the Hustla team and we will action your request.",
  },
  {
    title: "Breaches",
    body: "If a data breach happens, incidents are recorded and reported to the Nigeria Data Protection Commission as the law requires.",
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b-2 border-ink bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
          <Logo />
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink/70 hover:text-ink">
            <ArrowLeft className="h-4 w-4" strokeWidth={2.6} /> Back home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-zest px-3 py-1 text-xs font-bold uppercase shadow-nb-sm">
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.8} /> NDPA 2023 · GAID 2025
        </span>
        <h1 className="mt-4 font-display text-3xl uppercase leading-tight tracking-tight sm:text-4xl">
          Privacy notice
        </h1>
        <p className="mt-3 text-lg text-ink/70">
          Hustla is designed to comply with the Nigeria Data Protection Act (NDPA) 2023 and the
          Commission&apos;s General Application and Implementation Directive (GAID) 2025. Here is how
          we handle your data in plain language.
        </p>

        <div className="mt-8 space-y-4">
          {SECTIONS.map((section, i) => (
            <section key={section.title} className="rounded-2xl border-2 border-ink bg-card p-5 shadow-nb-sm">
              <h2 className="flex items-center gap-2 font-display text-lg uppercase tracking-tight">
                <span className="grid h-7 w-7 place-items-center rounded-lg border-2 border-ink bg-sun text-xs">
                  {i + 1}
                </span>
                {section.title}
              </h2>
              <p className="mt-2.5 leading-relaxed text-ink/80">{section.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-8 rounded-2xl border-2 border-ink bg-sun p-5 text-sm shadow-nb">
          <p className="font-bold">Before launch</p>
          <p className="mt-1 text-ink/80">
            We will confirm whether Hustla must register with the Nigeria Data Protection Commission
            and appoint a Data Protection Officer. Questions about your data? Contact the Hustla
            team.
          </p>
        </div>
      </main>
    </div>
  );
}
