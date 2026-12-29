import { Droplets, Ellipsis, Grid3x3, Hammer, Paintbrush, PlugZap, Scissors, Sparkles, SprayCan, Wind, Wrench, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/format";

const ICONS: Record<string, LucideIcon> = {
  plumber: Droplets,
  electrician: Zap,
  tailor: Scissors,
  mechanic: Wrench,
  carpenter: Hammer,
  painter: Paintbrush,
  cleaner: Sparkles,
  ac: Wind,
  generator: PlugZap,
  tiler: Grid3x3,
  hairdresser: Scissors,
  barber: SprayCan,
  other: Ellipsis,
};

export function TradeIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? Wrench;
  return <Icon className={className} strokeWidth={2.3} />;
}

const TILE_SIZES = {
  sm: "h-9 w-9 rounded-lg",
  md: "h-12 w-12 rounded-xl",
  lg: "h-16 w-16 rounded-2xl shadow-nb",
} as const;

export function TradeTile({
  icon,
  color,
  size = "md",
  className,
}: {
  icon: string;
  color: string;
  size?: keyof typeof TILE_SIZES;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center border-2 border-ink text-ink",
        TILE_SIZES[size],
        className
      )}
      style={{ backgroundColor: color }}
    >
      <TradeIcon icon={icon} className={size === "sm" ? "h-4 w-4" : size === "md" ? "h-6 w-6" : "h-8 w-8"} />
    </span>
  );
}
