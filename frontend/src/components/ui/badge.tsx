import type { HTMLAttributes } from "react";
import { cn } from "@/lib/format";

type Tone = "neutral" | "lime" | "sun" | "flame" | "volt" | "blush" | "danger" | "ink" | "sky" | "muted";

const TONES: Record<Tone, string> = {
  neutral: "bg-paper text-ink",
  lime: "bg-zest text-ink",
  sun: "bg-sun text-ink",
  flame: "bg-flame text-ink",
  volt: "bg-volt text-white",
  blush: "bg-blush text-ink",
  danger: "bg-danger text-white",
  ink: "bg-ink text-paper",
  sky: "bg-[#7dd3fc] text-ink",
  muted: "bg-line text-ink/70",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

export function Badge({ tone = "neutral", className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-bold uppercase leading-tight tracking-wide",
        TONES[tone],
        className
      )}
      {...rest}
    />
  );
}
