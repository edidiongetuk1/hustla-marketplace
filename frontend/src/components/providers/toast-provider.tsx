"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/format";

type Tone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}

interface ToastContextValue {
  toast: (message: string, tone?: Tone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: Tone = "success") => {
      const id = ++counter.current;
      setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismiss(id), 3600);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+1rem)] z-[100] flex flex-col items-center gap-2 px-4">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              "pointer-events-auto flex w-fit max-w-sm animate-pop items-start gap-2 rounded-xl border-2 border-ink px-4 py-3 text-sm font-bold shadow-nb",
              item.tone === "success" && "bg-zest text-ink",
              item.tone === "error" && "bg-danger text-white",
              item.tone === "info" && "bg-sun text-ink"
            )}
          >
            {item.tone === "success" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />}
            {item.tone === "error" && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />}
            {item.tone === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />}
            <span className="leading-snug">{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
