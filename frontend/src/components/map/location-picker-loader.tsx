"use client";

import dynamic from "next/dynamic";

export const LocationPicker = dynamic(() => import("./location-picker"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[240px] w-full animate-pulse-soft place-items-center rounded-2xl border-2 border-ink bg-line text-sm font-bold text-muted sm:h-[260px]">
      Loading map…
    </div>
  ),
});
