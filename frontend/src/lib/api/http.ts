import { ApiError } from "./error";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api"
).replace(/\/$/, "");

export const IS_MOCK = (process.env.NEXT_PUBLIC_API_MODE ?? "mock") !== "live";

// Demo affordances (test-account chips, "Demo: approve me now") are always on in mock mode and can
// be turned on against a live dev backend running with ALLOW_DEMO_APPROVE=true.
export const DEMO_TOOLS = IS_MOCK || process.env.NEXT_PUBLIC_DEMO_TOOLS === "1";

export const TOKEN_KEY = "hustla_token";

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

interface HttpOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  skipAuth?: boolean;
}

export async function http<T>(path: string, options: HttpOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (authToken && !options.skipAuth) headers.Authorization = `Bearer ${authToken}`;

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      "Can't reach the Hustla server. Check your connection and try again.",
      "NETWORK",
      0
    );
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const payload = data as { error?: { code?: string; message?: string }; message?: string } | null;
    const message =
      payload?.error?.message ?? payload?.message ?? "Something went wrong. Please try again.";
    const code = payload?.error?.code ?? "ERROR";
    if (response.status === 401 && !options.skipAuth) unauthorizedHandler?.();
    throw new ApiError(message, code, response.status);
  }

  return data as T;
}
