import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/format";

type Variant = "primary" | "secondary" | "dark" | "sun" | "danger" | "ghost" | "flame";
type Size = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
}

const VARIANTS: Record<Variant, string> = {
  primary: "bg-zest text-ink shadow-nb hover:bg-zest-dark",
  secondary: "bg-card text-ink shadow-nb hover:bg-paper",
  dark: "bg-ink text-paper shadow-[4px_4px_0_0_var(--color-zest)] hover:bg-ink/90",
  sun: "bg-sun text-ink shadow-nb hover:brightness-95",
  flame: "bg-flame text-ink shadow-nb hover:brightness-95",
  danger: "bg-danger text-white shadow-nb hover:brightness-95",
  ghost: "bg-transparent text-ink border-transparent shadow-none hover:bg-ink/5 active:translate-x-0 active:translate-y-0",
};

const SIZES: Record<Size, string> = {
  sm: "text-xs px-3 py-2 rounded-lg shadow-nb-sm gap-1.5",
  md: "text-sm px-4 py-3 rounded-xl gap-2",
  lg: "text-base px-5 py-4 rounded-xl gap-2.5 shadow-nb",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center border-2 border-ink font-bold leading-none transition-[transform,box-shadow,background-color] duration-100 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-volt/40 disabled:pointer-events-none disabled:opacity-50",
        VARIANTS[variant],
        SIZES[size],
        fullWidth && "w-full",
        className
      )}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      ) : (
        icon
      )}
      <span className={cn(variant === "ghost" && "underline-offset-2")}>{children}</span>
    </button>
  );
}
