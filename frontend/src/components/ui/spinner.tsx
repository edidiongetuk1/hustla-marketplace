import { cn } from "@/lib/format";

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink border-t-transparent",
        className
      )}
    />
  );
}

export function FullScreenLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper">
      <div className="grid h-14 w-14 animate-pop place-items-center rounded-2xl border-2 border-ink bg-zest font-display text-2xl shadow-nb">
        H
      </div>
      <p className="text-sm font-bold text-muted">{label}</p>
    </div>
  );
}
