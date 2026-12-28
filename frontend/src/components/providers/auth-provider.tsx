"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, onUnauthorized, setAuthToken, TOKEN_KEY } from "@/lib/api";
import type { AuthSession, User, WorkerMe } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  workerProfile: WorkerMe | null;
  loading: boolean;
  loginWithSession: (session: AuthSession) => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (user: User) => void;
  setWorkerProfile: (profile: WorkerMe | null) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [workerProfile, setWorkerProfile] = useState<WorkerMe | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setAuthToken(null);
    try {
      window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
    setUser(null);
    setWorkerProfile(null);
  }, []);

  const refresh = useCallback(async () => {
    const token = typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_KEY) : null;
    if (!token) {
      setAuthToken(null);
      setUser(null);
      setWorkerProfile(null);
      setLoading(false);
      return;
    }
    setAuthToken(token);
    try {
      const me = await api.auth.me();
      setUser(me.user);
      setWorkerProfile(me.workerProfile);
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    onUnauthorized(() => logout());
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      onUnauthorized(null);
    };
  }, [refresh, logout]);

  const loginWithSession = useCallback(async (session: AuthSession) => {
    setAuthToken(session.token);
    try {
      window.localStorage.setItem(TOKEN_KEY, session.token);
    } catch {
      // ignore storage errors
    }
    try {
      const me = await api.auth.me();
      setUser(me.user);
      setWorkerProfile(me.workerProfile);
    } catch {
      setUser(session.user);
      setWorkerProfile(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      workerProfile,
      loading,
      loginWithSession,
      refresh,
      setUser,
      setWorkerProfile,
      logout,
    }),
    [user, workerProfile, loading, loginWithSession, refresh, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
