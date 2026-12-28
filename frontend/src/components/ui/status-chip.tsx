import { Badge } from "./badge";
import type { BookingStatus } from "@/lib/types";

const MAP: Record<BookingStatus, { label: string; tone: "sun" | "sky" | "blush" | "lime" | "ink" | "muted" | "danger" }> = {
  REQUESTED: { label: "Requested", tone: "sun" },
  ACCEPTED: { label: "Accepted", tone: "sky" },
  IN_PROGRESS: { label: "In progress", tone: "blush" },
  COMPLETED: { label: "Completed", tone: "lime" },
  PAID: { label: "Paid", tone: "lime" },
  RATED: { label: "Rated", tone: "ink" },
  DECLINED: { label: "Declined", tone: "muted" },
  CANCELLED: { label: "Cancelled", tone: "muted" },
  DISPUTED: { label: "Disputed", tone: "danger" },
};

export function StatusChip({ status, className }: { status: BookingStatus; className?: string }) {
  const entry = MAP[status];
  return (
    <Badge tone={entry.tone} className={className}>
      {entry.label}
    </Badge>
  );
}

export function statusLabel(status: BookingStatus): string {
  return MAP[status].label;
}
