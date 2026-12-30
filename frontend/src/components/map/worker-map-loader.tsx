"use client";

import dynamic from "next/dynamic";

export const WorkerMap = dynamic(() => import("./worker-map"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[460px] w-full animate-pulse-soft place-items-center rounded-2xl border-2 border-ink bg-line text-sm font-bold text-muted xl:h-[min(72vh,680px)]">
      Loading map…
    </div>
  ),
});
