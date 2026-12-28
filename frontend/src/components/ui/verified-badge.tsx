import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/format";

export function VerifiedBadge({
  label = "Verified",
  size = "md",
  className,
}: {
  label?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border-2 border-ink bg-zest font-bold uppercase leading-none tracking-wide text-ink",
        size === "sm" ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-1 text-[10px]",
        className
      )}
    >
      <BadgeCheck className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={2.6} />
      {label}
    </span>
  );
}
