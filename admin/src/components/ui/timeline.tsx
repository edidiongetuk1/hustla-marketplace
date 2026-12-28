import { formatDateTime } from "@/lib/format";

export function Timeline({ events }: { events: { label: string; at: string | null }[] }) {
  const rows = events.filter((event): event is { label: string; at: string } => !!event.at);
  if (rows.length === 0) return <p className="text-xs text-muted">No activity recorded.</p>;
  return (
    <ul className="space-y-1.5 rounded-xl border-2 border-ink bg-card px-3 py-2.5 text-xs">
      {rows.map((event) => (
        <li key={event.label} className="flex items-baseline justify-between gap-3">
          <span className="flex items-center gap-2 font-bold">
            <span className="h-2 w-2 shrink-0 rounded-full bg-ink" />
            {event.label}
          </span>
          <span className="text-muted">{formatDateTime(event.at)}</span>
        </li>
      ))}
    </ul>
  );
}
