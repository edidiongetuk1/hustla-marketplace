import type { HTMLAttributes } from "react";
import { cn } from "@/lib/format";

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-2xl border-2 border-ink bg-card shadow-nb", className)}
      {...rest}
    />
  );
}
