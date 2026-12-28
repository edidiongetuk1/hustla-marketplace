// Browser-side client for the Hustla admin API. The admin JWT lives in localStorage
// under its own key and is sent as a Bearer token on every request.
import type {
  AdminBooking,
  AdminPaymentsResult,
  AdminStats,
  AdminVerification,
  AdminWorker,
  DisputeOutcome,
} from "./types";

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/+$/, "");
const TOKEN_KEY = "hustla_admin_token";

export const UNAUTHORIZED_EVENT = "hustla-admin-unauthorized";

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

export function getAdminToken(): string | null {
  if (!canUseStorage()) return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  if (!canUseStorage()) return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable (private mode) — the session just won't persist
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let code = "ERROR";
  let message = `Request failed (${res.status}).`;
  try {
    const data = (await res.json()) as { error?: { code?: string; message?: string } };
    if (data?.error?.message) message = data.error.message;
    if (data?.error?.code) code = data.error.code;
  } catch {
    // non-JSON error body
  }
  return new ApiError(message, code, res.status);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getAdminToken();
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method: opts.method ?? "GET", headers, body });
  } catch {
    throw new ApiError(
      "Can't reach the Hustla server. Make sure the backend is running on port 4000.",
      "NETWORK",
      0
    );
  }

  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401 && opts.auth !== false && token) {
      setAdminToken(null);
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw err;
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  try {
    return (text ? JSON.parse(text) : null) as T;
  } catch {
    throw new ApiError("The server sent an unexpected response.", "BAD_RESPONSE", res.status);
  }
}

async function fetchDocument(id: number): Promise<Blob> {
  const headers: Record<string, string> = {};
  const token = getAdminToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${BASE}/admin/verifications/${id}/document`, { headers });
  } catch {
    throw new ApiError(
      "Can't reach the Hustla server. Make sure the backend is running on port 4000.",
      "NETWORK",
      0
    );
  }
  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401 && token) {
      setAdminToken(null);
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw err;
  }
  return res.blob();
}

function qs(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const adminApi = {
  login: (email: string, password: string) =>
    request<{ token: string; email: string; expiresInSeconds: number }>("/admin/login", {
      method: "POST",
      body: { email, password },
      auth: false,
    }),
  me: () => request<{ email: string }>("/admin/me"),
  stats: () => request<AdminStats>("/admin/stats"),

  verifications: (status: string) =>
    request<{ verifications: AdminVerification[] }>(`/admin/verifications${qs({ status })}`),
  verificationDocument: (id: number) => fetchDocument(id),
  approveVerification: (id: number) =>
    request<AdminVerification>(`/admin/verifications/${id}/approve`, { method: "POST" }),
  rejectVerification: (id: number, note: string) =>
    request<AdminVerification>(`/admin/verifications/${id}/reject`, { method: "POST", body: { note } }),

  disputes: (status: string) => request<{ disputes: AdminBooking[] }>(`/admin/disputes${qs({ status })}`),
  resolveDispute: (id: string, outcome: DisputeOutcome, note: string) =>
    request<AdminBooking>(`/admin/disputes/${encodeURIComponent(id)}/resolve`, {
      method: "POST",
      body: { outcome, note },
    }),

  workers: (status: string, q: string) =>
    request<{ workers: AdminWorker[] }>(`/admin/workers${qs({ status, q })}`),
  updateWorker: (id: string, patch: { available?: boolean; suspended?: boolean }) =>
    request<AdminWorker>(`/admin/workers/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),

  bookings: (status: string, q: string) =>
    request<{ bookings: AdminBooking[] }>(`/admin/bookings${qs({ status, q })}`),
  booking: (id: string) => request<AdminBooking>(`/admin/bookings/${encodeURIComponent(id)}`),

  payments: (status: string) => request<AdminPaymentsResult>(`/admin/payments${qs({ status })}`),
};
