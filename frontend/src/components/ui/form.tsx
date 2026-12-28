import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/format";

const CONTROL =
  "w-full rounded-xl border-2 border-ink bg-card px-4 py-3 text-base text-ink shadow-nb-sm transition-shadow placeholder:text-muted/60 focus:shadow-nb focus:outline-none focus-visible:ring-4 focus-visible:ring-volt/30 disabled:bg-line/40 disabled:opacity-70";

export interface FieldProps {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  optional,
  children,
  className,
}: FieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-2 text-sm font-bold">
          <span>
            {label}
            {required && <span className="text-danger"> *</span>}
          </span>
          {optional && <span className="text-[11px] font-medium text-muted">Optional</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs font-bold text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({
  className,
  invalid,
  ...rest
}: ComponentPropsWithRef<"input"> & { invalid?: boolean }) {
  return (
    <input
      className={cn(CONTROL, invalid && "border-danger bg-danger-soft/50", className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}

export function Textarea({
  className,
  invalid,
  ...rest
}: ComponentPropsWithRef<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      className={cn(CONTROL, "min-h-[110px] resize-y leading-relaxed", invalid && "border-danger bg-danger-soft/50", className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}

export function Select({
  className,
  invalid,
  children,
  ...rest
}: ComponentPropsWithRef<"select"> & { invalid?: boolean }) {
  return (
    <select
      className={cn(CONTROL, "pr-10", invalid && "border-danger bg-danger-soft/50", className)}
      aria-invalid={invalid || undefined}
      {...rest}
    >
      {children}
    </select>
  );
}
