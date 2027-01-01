import type { Request } from "express";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

// Per-key sliding-window limiter held in process memory. On serverless hosting each warm
// instance keeps its own window, which still stops a single attacker hammering one endpoint.
const MAX_BUCKETS = 10_000;

export class RateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  hit(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const hits = (this.buckets.get(key) ?? []).filter((time) => time > cutoff);
    if (hits.length >= this.limit) {
      this.buckets.set(key, hits);
      const retryAfterSeconds = Math.max(1, Math.ceil((hits[0] + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    hits.push(now);
    this.buckets.set(key, hits);
    if (this.buckets.size > MAX_BUCKETS) this.prune(cutoff);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private prune(cutoff: number): void {
    for (const [key, hits] of this.buckets) {
      if (hits.length === 0 || hits[hits.length - 1] <= cutoff) this.buckets.delete(key);
    }
  }
}

// Requires `app.set("trust proxy", 1)` behind a reverse proxy (Vercel) so req.ip is the caller.
export function clientIp(req: Request): string {
  return req.ip ?? "unknown";
}
