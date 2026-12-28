import Link from "next/link";
import { cn } from "@/lib/format";

export function Logo({
  className,
  href = "/",
  light = false,
}: {
  className?: string;
  href?: string | null;
  light?: boolean;
}) {
  const inner = (
    <>
      <span className="relative grid h-9 w-9 place-items-center rounded-xl border-2 border-ink bg-zest text-ink shadow-nb-sm transition-transform duration-200 group-hover:-rotate-6">
        <span className="font-display text-lg leading-none">H</span>
        <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-ink bg-flame" />
      </span>
      <span className={cn("font-display text-xl uppercase tracking-tight", light ? "text-paper" : "text-ink")}>
        Hustla
      </span>
    </>
  );
  if (!href) return <span className={cn("inline-flex items-center gap-2", className)}>{inner}</span>;
  return (
    <Link href={href} aria-label="Hustla home" className={cn("group inline-flex items-center gap-2", className)}>
      {inner}
    </Link>
  );
}
