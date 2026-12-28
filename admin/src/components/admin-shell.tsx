"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, LayoutDashboard, LogOut, Scale, ShieldCheck, Users, Wallet } from "lucide-react";
import { cn } from "@/lib/format";
import { useAdminAuth } from "./providers/admin-auth-provider";
import { useAdminStats } from "./providers/admin-stats-provider";
import { Button } from "./ui/button";
import { FullScreenLoader } from "./ui/spinner";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: "pending" | "disputes";
}

const NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/verifications", label: "Verifications", icon: ShieldCheck, badge: "pending" },
  { href: "/disputes", label: "Disputes", icon: Scale, badge: "disputes" },
  { href: "/workers", label: "Workers", icon: Users },
  { href: "/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/payments", label: "Payments", icon: Wallet },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const { status, email, logout } = useAdminAuth();
  const { stats } = useAdminStats();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === "guest") router.replace("/login");
  }, [status, router]);

  if (status !== "authed") {
    return <FullScreenLoader label={status === "checking" ? "Checking your session…" : "Redirecting to sign in…"} />;
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-5 border-b-2 border-ink bg-ink px-4 py-5 text-paper lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-b-0 lg:border-r-2">
        <Link href="/" className="flex w-fit items-center gap-3" aria-label="Hustla Admin home">
          <span className="grid h-11 w-11 place-items-center rounded-xl border-2 border-ink bg-zest font-display text-xl text-ink shadow-[3px_3px_0_0_#fff8e7]">
            H
          </span>
          <span className="leading-none">
            <span className="block font-display text-lg tracking-wide">HUSTLA</span>
            <span className="mt-1 inline-block rounded-full border-2 border-zest px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-zest">
              Admin
            </span>
          </span>
        </Link>

        <nav
          className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0"
          aria-label="Admin sections"
        >
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const count =
              item.badge === "pending"
                ? stats?.pendingVerifications
                : item.badge === "disputes"
                  ? stats?.openDisputes
                  : undefined;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/50",
                  active
                    ? "border-zest bg-zest text-ink shadow-[3px_3px_0_0_#fff8e7]"
                    : "border-transparent text-paper/80 hover:border-paper/30 hover:bg-paper/10 hover:text-paper"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={2.4} />
                <span>{item.label}</span>
                {count != null && count > 0 && (
                  <span
                    className={cn(
                      "ml-auto inline-flex min-w-6 items-center justify-center rounded-full border-2 border-ink px-1.5 py-0.5 text-[10px] leading-none",
                      item.badge === "disputes" ? "bg-danger text-white" : "bg-sun text-ink"
                    )}
                  >
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-between gap-3 border-t-2 border-paper/15 pt-4 lg:mt-auto">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-paper/50">Signed in as</p>
            <p className="truncate text-sm font-bold">{email ?? "Admin"}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<LogOut className="h-3.5 w-3.5" strokeWidth={2.6} />}
            onClick={logout}
          >
            Log out
          </Button>
        </div>
      </aside>

      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
