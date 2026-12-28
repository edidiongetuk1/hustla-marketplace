"use client";

import { useCallback, useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { errorMessage } from "./api";

interface QueryState<T> {
  queryId: string;
  data: T | null;
  error: string | null;
}

/**
 * Small data hook: refetches whenever `key` changes or reload() is called, ignores stale
 * responses, and keeps the previous data visible while the next result is in flight.
 */
export function useAdminQuery<T>(key: string, fetcher: () => Promise<T>) {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<QueryState<T> | null>(null);
  const queryId = `${key}#${nonce}`;

  useEffect(() => {
    let cancelled = false;
    fetcher().then(
      (result) => {
        if (!cancelled) setState({ queryId, data: result, error: null });
      },
      (err) => {
        if (!cancelled) setState({ queryId, data: null, error: errorMessage(err) });
      }
    );
    return () => {
      cancelled = true;
    };
    // `fetcher` closes over the same filter state that makes up `queryId`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryId]);

  const reload = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  const setData = useCallback((updater: SetStateAction<T | null>) => {
    setState((current) => {
      if (!current) return current;
      const next = typeof updater === "function" ? (updater as (prev: T | null) => T | null)(current.data) : updater;
      return { ...current, data: next };
    });
  }, []);

  const fresh = state !== null && state.queryId === queryId;
  return {
    data: state?.data ?? null,
    setData: setData as Dispatch<SetStateAction<T | null>>,
    loading: !fresh,
    error: fresh ? state.error : null,
    reload,
  };
}
