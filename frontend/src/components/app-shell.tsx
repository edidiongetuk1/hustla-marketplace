"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardList, LayoutGrid, Search, UserRound } from "lucide-react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/components/providers/auth-provider";
import { Avatar } from "@/components/ui/avatar";
import { FullScreenLoader } from "@/components/ui/spinner";
import { cn } from "@/lib/format";
import type { Role } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: typeof Search;
  match: (pathname: string) => boolean;
}

const CUSTOMER_NAV: NavItem[] = [
  {
    href: "/search",
    label: "Find",
    icon: Search,
    match: (p) => p === "/search" || p.startsWith("/search/") || p.startsWith("/workers/"),
  },
  {
    href: "/bookings",
    label: "Bookings",
    icon: ClipboardList,
    match: (p) => p.startsWith("/bookings") || p.startsWith("/book/"),
  },
  {
    href: "/account",
    label: "Account",
    icon: UserRound,
    match: (p) => p.startsWith("/account"),
  },
];

const WORKER_NAV: NavItem[] = [
  {
    href: "/worker",
    label: "Dashboard",
    icon: LayoutGrid,
    match: (p) => p === "/worker" || p.startsWith("/worker/profile"),
  },
  {
    href: "/bookings",
    label: "Jobs",
    icon: ClipboardList,
    match: (p) => p.startsWith("/bookings"),
  },
  {
    href: "/account",
    label: "Account",
    icon: UserRound,
    match: (p) => p.startsWith("/account"),
  },
];

function BottomNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const items = role === "WORKER" ? WORKER_NAV : CUSTOMER_NAV;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur xl:hidden">
      <div className="mx-auto flex max-w-xl items-center justify-around gap-2 px-4 py-2.5">
        {items.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold transition-colors",
                active
                  ? "border-2 border-ink bg-zest text-ink shadow-nb-sm"
                  : "border-2 border-transparent text-muted hover:bg-ink/5 hover:text-ink"
              )}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.8 : 2.2} />
              {item.label}
            </Link>
          );
        })}
      </div>
      <div className="h-[env(safe-area-inset-bottom)]" />
    </nav>
  );
}

function SideNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const { user, workerProfile } = useAuth();
  const items = role === "WORKER" ? WORKER_NAV : CUSTOMER_NAV;
  if (!user) return null;
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 overflow-y-auto border-r-2 border-ink bg-card px-4 py-6 xl:block">
      <div className="flex min-h-full flex-col">
        <Logo href={role === "WORKER" ? "/worker" : "/search"} />
        <nav className="mt-8 flex flex-col gap-2" aria-label="Main">
          {items.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-bold transition-colors",
                  active
                    ? "border-2 border-ink bg-zest text-ink shadow-nb-sm"
                    : "border-2 border-transparent text-muted hover:bg-ink/5 hover:text-ink"
                )}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.8 : 2.2} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto pt-6">
          <div className="border-t-2 border-dashed border-ink/15 pt-4">
            <Link href="/account" className="flex items-center gap-2.5 rounded-xl p-2 transition-colors hover:bg-paper">
              <Avatar
                name={user.name}
                color={workerProfile?.avatarColor ?? "#ffd23f"}
                photoUrl={workerProfile?.photoUrl}
                size="sm"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold leading-tight">{user.name}</span>
                <span className="block text-[11px] font-semibold text-muted">
                  {role === "WORKER" ? "Worker account" : "Customer account"}
                </span>
              </span>
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, workerProfile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const needsOnboarding =
    !!user && user.role === "WORKER" && !!workerProfile && !workerProfile.onboardingComplete;
  const onOnboarding = pathname.startsWith("/worker/onboarding");
  const wrongAreaForWorker =
    !!user &&
    user.role === "WORKER" &&
    (pathname.startsWith("/search") || pathname.startsWith("/book/") || pathname.startsWith("/workers/"));
  const wrongAreaForCustomer =
    !!user &&
    user.role === "CUSTOMER" &&
    (pathname === "/worker" || pathname.startsWith("/worker/"));

  useEffect(() => {
    if (loading) return;
    if (!user) {
      const next = encodeURIComponent(pathname || "/search");
      router.replace(`/login?next=${next}`);
      return;
    }
    if (needsOnboarding && !onOnboarding) {
      router.replace("/worker/onboarding");
      return;
    }
    if (user.role === "WORKER" && workerProfile?.onboardingComplete && onOnboarding) {
      router.replace("/worker");
      return;
    }
    if (wrongAreaForWorker) {
      router.replace("/worker");
      return;
    }
    if (wrongAreaForCustomer) {
      router.replace("/search");
    }
  }, [
    loading,
    user,
    workerProfile,
    pathname,
    onOnboarding,
    needsOnboarding,
    wrongAreaForWorker,
    wrongAreaForCustomer,
    router,
  ]);

  if (loading || !user) return <FullScreenLoader />;

  const redirecting =
    (needsOnboarding && !onOnboarding) ||
    (user.role === "WORKER" && workerProfile?.onboardingComplete && onOnboarding) ||
    wrongAreaForWorker ||
    wrongAreaForCustomer;

  if (redirecting) return <FullScreenLoader label="Taking you there…" />;

  return (
    <div className="min-h-dvh bg-paper xl:flex">
      {!onOnboarding && <SideNav role={user.role} />}
      <div className="min-w-0 flex-1">
        <div className={cn("mx-auto w-full max-w-xl xl:max-w-6xl", onOnboarding ? "pb-8" : "pb-28 xl:pb-12")}>
          {children}
        </div>
      </div>
      {!onOnboarding && <BottomNav role={user.role} />}
    </div>
  );
}
