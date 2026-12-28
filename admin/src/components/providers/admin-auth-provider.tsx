"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { adminApi, getAdminToken, setAdminToken, UNAUTHORIZED_EVENT } from "@/lib/api";

type Status = "checking" | "authed" | "guest";

interface AdminAuthValue {
  status: Status;
  email: string | null;
  logout: () => void;
}

const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("checking");
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    function handleUnauthorized() {
      if (cancelled) return;
      setEmail(null);
      setStatus("guest");
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);

    const token = getAdminToken();
    if (!token) {
      // Defer so the first paint isn't a flash of the loader when there is no session.
      queueMicrotask(() => {
        if (!cancelled) setStatus("guest");
      });
    } else {
      adminApi
        .me()
        .then((me) => {
          if (cancelled) return;
          setEmail(me.email);
          setStatus("authed");
        })
        .catch(() => {
          if (cancelled) return;
          setAdminToken(null);
          setEmail(null);
          setStatus("guest");
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, []);

  const logout = useCallback(() => {
    setAdminToken(null);
    setEmail(null);
    setStatus("guest");
  }, []);

  return <AdminAuthContext.Provider value={{ status, email, logout }}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error("useAdminAuth must be used inside AdminAuthProvider");
  return ctx;
}
