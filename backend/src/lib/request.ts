import type { Request } from "express";

// JSON body as a plain object. Missing or non-object bodies become {}.
export function bodyOf(req: Request): Record<string, unknown> {
  const body = req.body as unknown;
  if (body && typeof body === "object" && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  return {};
}

export function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function queryStr(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}
