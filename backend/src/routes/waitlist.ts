import { Router } from "express";
import type { AppContext } from "../context.js";
import { isValidNgPhone, normalizePhone } from "../domain/format.js";
import { fail } from "../lib/errors.js";
import { RateLimiter, clientIp } from "../lib/rate-limit.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";

async function positionOf(ctx: AppContext, id: number): Promise<number> {
  const row = await ctx.db.get<{ count: number }>("SELECT COUNT(*) AS count FROM waitlist WHERE id <= ?", [id]);
  return Number(row?.count ?? 0);
}

export function waitlistRouter(ctx: AppContext): Router {
  const router = Router();
  const joinLimiter = new RateLimiter(30, 60 * 60 * 1000);

  router.post("/", async (req, res) => {
    const limit = joinLimiter.hit(clientIp(req));
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      fail("Too many signups from this connection. Please try again later.", "TOO_MANY_REQUESTS", 429);
    }
    const body = bodyOf(req);
    const name = str(body.name).trim();
    if (name.length < 2) fail("Please tell us your name.");
    if (!isValidNgPhone(str(body.phone))) {
      fail("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
    }
    const phone = normalizePhone(str(body.phone));

    const existing = await ctx.db.get<{ id: number }>("SELECT id FROM waitlist WHERE phone = ?", [phone]);
    if (existing) {
      res.json({ ok: true, position: await positionOf(ctx, existing.id) });
      return;
    }

    const role = str(body.role) === "WORKER" ? "WORKER" : "CUSTOMER";
    const area = str(body.area).trim() || null;
    const tradeId = str(body.tradeId).trim() || null;
    const inserted = await ctx.db.get<{ id: number }>(
      "INSERT INTO waitlist (name, phone, role, area, trade_id, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
      [name, phone, role, area, tradeId, nowIso()]
    );
    res.json({ ok: true, position: await positionOf(ctx, Number(inserted!.id)) });
  });

  return router;
}
