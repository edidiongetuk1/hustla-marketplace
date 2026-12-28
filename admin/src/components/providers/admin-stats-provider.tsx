"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { adminApi, errorMessage } from "@/lib/api";
import type { AdminStats } from "@/lib/types";
import { useAdminAuth } from "./admin-auth-provider";

interface AdminStatsValue {
  stats: AdminStats | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

const AdminStatsContext = createContext<AdminStatsValue | null>(null);

interface StatsState {
  key: string;
  stats: AdminStats | null;
  error: string | null;
}

export function AdminStatsProvider({ children }: { children: ReactNode }) {
  const { status } = useAdminAuth();
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<StatsState | null>(null);

  useEffect(() => {
    if (status !== "authed") return;
    let cancelled = false;
    const key = `authed:${nonce}`;
    adminApi.stats().then(
      (data) => {
        if (!cancelled) setState({ key, stats: data, error: null });
      },
      (err) => {
        if (!cancelled) setState({ key, stats: null, error: errorMessage(err) });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [status, nonce]);

  const refresh = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  const key = status === "authed" ? `authed:${nonce}` : null;
  const fresh = key !== null && state?.key === key;

  return (
    <AdminStatsContext.Provider
      value={{
        stats: key === null ? null : (state?.stats ?? null),
        loading: key !== null && !fresh,
        error: fresh ? state.error : null,
        refresh,
      }}
    >
      {children}
    </AdminStatsContext.Provider>
  );
}

export function useAdminStats(): AdminStatsValue {
  const ctx = useContext(AdminStatsContext);
  if (!ctx) throw new Error("useAdminStats must be used inside AdminStatsProvider");
  return ctx;
}
