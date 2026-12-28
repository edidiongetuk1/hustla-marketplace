"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/format";

const SIZE_MAP = { sm: "h-3.5 w-3.5", md: "h-4 w-4", lg: "h-5 w-5", xl: "h-8 w-8" };

export function Stars({
  value,
  size = "md",
  className,
}: {
  value: number | null | undefined;
  size?: keyof typeof SIZE_MAP;
  className?: string;
}) {
  const rounded = value != null ? Math.round(value) : 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={value != null ? `${value} out of 5 stars` : "No ratings yet"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            SIZE_MAP[size],
            i <= rounded ? "fill-sun text-ink" : "fill-transparent text-ink/25"
          )}
          strokeWidth={2.4}
        />
      ))}
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
  size = "xl",
}: {
  value: number;
  onChange: (value: number) => void;
  size?: keyof typeof SIZE_MAP;
}) {
  return (
    <div className="flex items-center justify-center gap-2" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} star${i > 1 ? "s" : ""}`}
          onClick={() => onChange(i)}
          className="rounded-lg p-0.5 transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40"
        >
          <Star
            className={cn(
              SIZE_MAP[size],
              "transition-colors",
              i <= value ? "fill-sun text-ink" : "fill-transparent text-ink/25 hover:text-ink/50"
            )}
            strokeWidth={2.4}
          />
        </button>
      ))}
    </div>
  );
}
