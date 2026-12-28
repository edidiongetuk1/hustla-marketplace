"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function Sheet({ open, onClose, title, description, children, footer, className }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/60 backdrop-blur-[2px]"
      />
      <div
        className={cn(
          "relative flex max-h-[88dvh] w-full animate-pop flex-col overflow-hidden rounded-t-3xl border-2 border-ink bg-paper shadow-nb-lg sm:max-w-md sm:rounded-3xl",
          className
        )}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-12 shrink-0 rounded-full bg-ink/20 sm:hidden" />
        {(title || description) && (
          <div className="flex items-start justify-between gap-3 border-b-2 border-ink bg-card px-5 py-4">
            <div>
              {title && <h2 className="font-display text-lg uppercase leading-tight tracking-tight">{title}</h2>}
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-ink bg-paper shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              <X className="h-4 w-4" strokeWidth={2.8} />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="border-t-2 border-ink bg-card px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}
