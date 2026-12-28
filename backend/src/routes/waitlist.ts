import { Router } from "express";
import type { AppContext } from "../context.js";
import { isValidNgPhone, normalizePhone } from "../domain/format.js";
import { fail } from "../lib/errors.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";

function positionOf(ctx: AppContext, id: number): number {
  const row = ctx.db.prepare("SELECT COUNT(*) AS count FROM waitlist WHERE id <= ?").get(id) as { count: number };
  return row.count;
}

export function waitlistRouter(ctx: AppContext): Router {
  const router = Router();

  router.post("/", (req, res) => {
    const body = bodyOf(req);
    const name = str(body.name).trim();
    if (name.length < 2) fail("Please tell us your name.");
    if (!isValidNgPhone(str(body.phone))) {
      fail("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
    }
    const phone = normalizePhone(str(body.phone));

    const existing = ctx.db.prepare("SELECT id FROM waitlist WHERE phone = ?").get(phone) as
      | { id: number }
      | undefined;
    if (existing) {
      res.json({ ok: true, position: positionOf(ctx, existing.id) });
      return;
    }

    const role = str(body.role) === "WORKER" ? "WORKER" : "CUSTOMER";
    const area = str(body.area).trim() || null;
    const tradeId = str(body.tradeId).trim() || null;
    const result = ctx.db
      .prepare("INSERT INTO waitlist (name, phone, role, area, trade_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(name, phone, role, area, tradeId, nowIso());
    res.json({ ok: true, position: positionOf(ctx, Number(result.lastInsertRowid)) });
  });

  return router;
}
