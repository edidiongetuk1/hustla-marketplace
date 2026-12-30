"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/format";

export interface TopBarProps {
  title: ReactNode;
  subtitle?: ReactNode;
  backHref?: string;
  showBack?: boolean;
  right?: ReactNode;
  className?: string;
  sticky?: boolean;
}

export function TopBar({ title, subtitle, backHref, showBack = true, right, className, sticky = true }: TopBarProps) {
  const router = useRouter();
  return (
    <header
      className={cn(
        "z-30 border-b-2 border-ink bg-paper/95 pt-[env(safe-area-inset-top)] backdrop-blur",
        sticky && "sticky top-0",
        className
      )}
    >
      <div className="flex items-center gap-3 px-4 py-3 lg:px-8">
        {showBack &&
          (backHref ? (
            <Link
              href={backHref}
              aria-label="Go back"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => router.back()}
              aria-label="Go back"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-card shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
            </button>
          ))}
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-lg uppercase leading-tight tracking-tight">{title}</div>
          {subtitle && <div className="truncate text-xs font-semibold text-muted">{subtitle}</div>}
        </div>
        {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
      </div>
    </header>
  );
}
