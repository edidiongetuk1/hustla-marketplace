import crypto from "node:crypto";
import { Router } from "express";
import type { AppContext } from "../context.js";
import { isValidNgPhone, normalizePhone } from "../domain/format.js";
import { pickAvatarColor } from "../domain/trades.js";
import type { OtpRow, Role, UserRow } from "../domain/types.js";
import { fail } from "../lib/errors.js";
import { nextSeq } from "../lib/db.js";
import { signAuthToken, signSignupToken, verifySignupToken } from "../lib/jwt.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { authed, requireAuth } from "../middleware/auth.js";
import { otpMessage } from "../providers/sms.js";
import { toWorkerMe, userToJson } from "../services/views.js";
import { workerOf } from "../services/access.js";

const PHONE_ERROR = "Enter a valid Nigerian phone number, e.g. 0803 123 4567.";
const OTP_ERROR = "That code is incorrect. Check your messages and try again.";

function hashOtp(secret: string, phone: string, code: string): string {
  return crypto.createHmac("sha256", secret).update(`${phone}:${code}`).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  if (left.length === 0 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function authRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config } = ctx;

  router.post("/otp/request", async (req, res) => {
    const body = bodyOf(req);
    const rawPhone = str(body.phone);
    if (!isValidNgPhone(rawPhone)) fail(PHONE_ERROR);
    const phone = normalizePhone(rawPhone);
    const now = Date.now();
    const existing = await db.get<OtpRow>("SELECT * FROM otp_codes WHERE phone = ?", [phone]);

    // Resend throttling applies to real SMS delivery. The dev code is fixed and free.
    if (!config.otp.devCode && existing && now - existing.last_sent_at < config.otp.resendCooldownSeconds * 1000) {
      fail("Please wait a few seconds before requesting another code.", "TOO_MANY_REQUESTS", 429);
    }

    const code = config.otp.devCode || String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    try {
      await ctx.sms.send(phone, otpMessage(config, code));
    } catch (error) {
      console.error("[otp] SMS delivery failed:", error instanceof Error ? error.message : error);
      fail("We couldn't send your code right now. Please try again.", "SMS_FAILED", 502);
    }

    await db.run(
      `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, last_sent_at)
       VALUES (?, ?, ?, 0, ?)
       ON CONFLICT(phone) DO UPDATE SET
         code_hash = excluded.code_hash,
         expires_at = excluded.expires_at,
         attempts = 0,
         last_sent_at = excluded.last_sent_at`,
      [phone, hashOtp(config.jwtSecret, phone, code), now + config.otp.expiresInSeconds * 1000, now]
    );

    res.json({
      sent: true,
      ...(config.otp.devCode ? { devCode: config.otp.devCode } : {}),
      expiresInSeconds: config.otp.expiresInSeconds,
    });
  });

  router.post("/otp/verify", async (req, res) => {
    const body = bodyOf(req);
    const rawPhone = str(body.phone);
    if (!isValidNgPhone(rawPhone)) fail(PHONE_ERROR);
    const phone = normalizePhone(rawPhone);
    const code = str(body.code).trim();

    if (config.otp.devCode) {
      if (code !== config.otp.devCode) fail(OTP_ERROR, "INVALID_OTP");
    } else {
      const row = await db.get<OtpRow>("SELECT * FROM otp_codes WHERE phone = ?", [phone]);
      if (!row) fail("Request a code before continuing.", "OTP_REQUIRED");
      if (Date.now() > row.expires_at) {
        await db.run("DELETE FROM otp_codes WHERE phone = ?", [phone]);
        fail("That code has expired. Request a new one.", "OTP_EXPIRED");
      }
      if (row.attempts >= config.otp.maxAttempts) {
        fail("Too many incorrect attempts. Request a new code.", "TOO_MANY_ATTEMPTS", 429);
      }
      if (!safeEqualHex(row.code_hash, hashOtp(config.jwtSecret, phone, code))) {
        await db.run("UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = ?", [phone]);
        fail(OTP_ERROR, "INVALID_OTP");
      }
      // One-time use.
      await db.run("DELETE FROM otp_codes WHERE phone = ?", [phone]);
    }

    const user = await db.get<UserRow>("SELECT * FROM users WHERE phone = ?", [phone]);
    if (user) {
      res.json({ status: "AUTHENTICATED", token: signAuthToken(config, user.id), user: userToJson(user) });
      return;
    }
    res.json({ status: "NEEDS_PROFILE", signupToken: signSignupToken(config, phone) });
  });

  router.post("/signup/complete", async (req, res) => {
    const body = bodyOf(req);
    const phone = verifySignupToken(config, str(body.signupToken));
    const name = str(body.name).trim();
    if (name.length < 2) fail("Please enter your full name.");
    const role = str(body.role);
    if (role !== "CUSTOMER" && role !== "WORKER") {
      fail("Choose whether you want to hire or find work.");
    }

    const existing = await db.get<UserRow>("SELECT * FROM users WHERE phone = ?", [phone]);
    if (existing) {
      res.json({ token: signAuthToken(config, existing.id), user: userToJson(existing) });
      return;
    }

    const user = await db.transaction(async (tx) => {
      const seq = await nextSeq(tx);
      const createdAt = nowIso();
      const row: UserRow = { id: `u_${seq}`, name, phone, role: role as Role, created_at: createdAt };
      await tx.run("INSERT INTO users (id, name, phone, role, created_at) VALUES (?, ?, ?, ?, ?)", [
        row.id,
        row.name,
        row.phone,
        row.role,
        row.created_at,
      ]);
      if (role === "WORKER") {
        // Placeholder worker row until onboarding fills in trade, area, rate and portfolio.
        await tx.run(
          `INSERT INTO workers (
             id, user_id, name, trade_id, bio, area, lat, lng, rate_from, available, photo_url, avatar_color,
             portfolio, member_since, verification_status, verification_note, onboarding_complete, jobs_completed_base
           ) VALUES (?, ?, ?, 'plumber', '', '', 0, 0, 0, TRUE, NULL, ?, '[]', ?, 'UNVERIFIED', NULL, FALSE, 0)`,
          [`wk_${seq}`, row.id, name, pickAvatarColor(seq), createdAt]
        );
      }
      return row;
    });

    res.json({ token: signAuthToken(config, user.id), user: userToJson(user) });
  });

  router.get("/me", requireAuth(config, db), async (req, res) => {
    const user = authed(req);
    const worker = await workerOf(db, user);
    res.json({ user: userToJson(user), workerProfile: worker ? await toWorkerMe(db, worker) : null });
  });

  return router;
}

export function meRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config } = ctx;

  router.patch("/", requireAuth(config, db), async (req, res) => {
    const user = authed(req);
    const body = bodyOf(req);
    if (body.name !== undefined) {
      const name = str(body.name).trim();
      if (name.length < 2) fail("Please enter your full name.");
      await db.transaction(async (tx) => {
        await tx.run("UPDATE users SET name = ? WHERE id = ?", [name, user.id]);
        await tx.run("UPDATE workers SET name = ? WHERE user_id = ?", [name, user.id]);
      });
    }
    const updated = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [user.id]);
    res.json(userToJson(updated as UserRow));
  });

  return router;
}
