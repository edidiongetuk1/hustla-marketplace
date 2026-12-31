import { useEffect } from "react";

// Re-runs a loader on an interval while the tab is visible and again as soon as it regains
// focus, so changes made by the other side (worker, customer, admin, payment webhook) appear
// without a manual browser refresh.
export function useAutoRefresh(load: () => void, intervalMs = 10000): void {
  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "visible") load();
    };
    const timer = window.setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("focus", run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("focus", run);
    };
  }, [load, intervalMs]);
}
