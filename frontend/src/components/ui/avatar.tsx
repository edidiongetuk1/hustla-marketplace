import { initials, cn } from "@/lib/format";

const SIZES = {
  xs: "h-8 w-8 text-xs rounded-lg border-2",
  sm: "h-10 w-10 text-sm rounded-lg border-2",
  md: "h-12 w-12 text-base rounded-xl border-2",
  lg: "h-16 w-16 text-xl rounded-xl border-2",
  xl: "h-24 w-24 text-3xl rounded-2xl border-2",
} as const;

export interface AvatarProps {
  name: string;
  color: string;
  photoUrl?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}

export function Avatar({ name, color, photoUrl, size = "md", className }: AvatarProps) {
  return (
    <div
      className={cn(
        "flex shrink-0 select-none items-center justify-center overflow-hidden border-ink font-display text-ink shadow-nb-sm",
        SIZES[size],
        className
      )}
      style={{ backgroundColor: color }}
      aria-hidden
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        initials(name)
      )}
    </div>
  );
}
