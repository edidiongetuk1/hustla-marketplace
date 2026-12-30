"use client";

import dynamic from "next/dynamic";

export const JobMap = dynamic(() => import("./job-map"), {
  ssr: false,
  loading: () => (
    <div className="overflow-hidden rounded-2xl border-2 border-ink bg-card shadow-nb">
      <div className="h-20 animate-pulse-soft bg-line/60" />
      <div className="grid h-[260px] w-full animate-pulse-soft place-items-center border-y-2 border-ink bg-line text-sm font-bold text-muted sm:h-[320px]">
        Loading map…
      </div>
      <div className="h-24 animate-pulse-soft bg-line/60" />
    </div>
  ),
});
