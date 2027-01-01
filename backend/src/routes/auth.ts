import crypto from "node:crypto";
import { Router } from "express";
import type { AppContext } from "../context.js";
import { isValidEmail, isValidNgPhone, normalizeEmail, normalizePhone } from "../domain/format.js";
import { pickAvatarColor } from "../domain/trades.js";
import type { EmailOtpRow, Role, UserRow } from "../domain/types.js";
import { fail } from "../lib/errors.js";
import { nextSeq } from "../lib/db.js";
import { RateLimiter, clientIp } from "../lib/rate-limit.js";
import { signAuthToken, signSignupToken, verifySignupToken } from "../lib/jwt.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { authed, requireAuth } from "../middleware/auth.js";
import { otpEmail } from "../providers/email.js";
import { toWorkerMe, userToJson } from "../services/views.js";
import { workerOf } from "../services/access.js";

const EMAIL_ERROR = "Enter a valid email address, e.g. name@example.com.";
const PHONE_ERROR = "Enter a valid Nigerian phone number, e.g. 0803 123 4567.";
const OTP_ERROR = "That code is incorrect. Check your email and try again.";

function hashOtp(secret: string, email: string, code: string): string {
  return crypto.createHmac("sha256", secret).update(`${email}:${code}`).digest("hex");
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
  const otpRequestLimiter = new RateLimiter(20, 15 * 60 * 1000);
  const otpVerifyLimiter = new RateLimiter(30, 15 * 60 * 1000);

  router.post("/otp/request", async (req, res) => {
    const body = bodyOf(req);
    const rawEmail = str(body.email);
    if (!isValidEmail(rawEmail)) fail(EMAIL_ERROR);
    const ipLimit = otpRequestLimiter.hit(clientIp(req));
    if (!ipLimit.allowed) {
      res.setHeader("Retry-After", String(ipLimit.retryAfterSeconds));
      fail("Too many code requests from this connection. Please wait a few minutes and try again.", "TOO_MANY_REQUESTS", 429);
    }
    const email = normalizeEmail(rawEmail);
    const now = Date.now();
    const existing = await db.get<EmailOtpRow>("SELECT * FROM email_otp_codes WHERE email = ?", [email]);

    // Resend throttling applies to real email delivery. The dev code is fixed and free.
    if (!config.otp.devCode && existing && now - existing.last_sent_at < config.otp.resendCooldownSeconds * 1000) {
      fail("Please wait a few seconds before requesting another code.", "TOO_MANY_REQUESTS", 429);
    }

    const code = config.otp.devCode || String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    try {
      await ctx.email.send(email, otpEmail(config, code));
    } catch (error) {
      console.error("[otp] Email delivery failed:", error instanceof Error ? error.message : error);
      fail("We couldn't send your code right now. Please try again.", "EMAIL_FAILED", 502);
    }

    await db.run(
      `INSERT INTO email_otp_codes (email, code_hash, expires_at, attempts, last_sent_at)
       VALUES (?, ?, ?, 0, ?)
       ON CONFLICT(email) DO UPDATE SET
         code_hash = excluded.code_hash,
         expires_at = excluded.expires_at,
         attempts = 0,
         last_sent_at = excluded.last_sent_at`,
      [email, hashOtp(config.jwtSecret, email, code), now + config.otp.expiresInSeconds * 1000, now]
    );

    res.json({
      sent: true,
      ...(config.otp.devCode ? { devCode: config.otp.devCode } : {}),
      expiresInSeconds: config.otp.expiresInSeconds,
    });
  });

  router.post("/otp/verify", async (req, res) => {
    const body = bodyOf(req);
    const rawEmail = str(body.email);
    if (!isValidEmail(rawEmail)) fail(EMAIL_ERROR);
    const ipLimit = otpVerifyLimiter.hit(clientIp(req));
    if (!ipLimit.allowed) {
      res.setHeader("Retry-After", String(ipLimit.retryAfterSeconds));
      fail("Too many verification attempts from this connection. Please wait a few minutes and try again.", "TOO_MANY_REQUESTS", 429);
    }
    const email = normalizeEmail(rawEmail);
    const code = str(body.code).trim();

    if (config.otp.devCode) {
      if (code !== config.otp.devCode) fail(OTP_ERROR, "INVALID_OTP");
    } else {
      const row = await db.get<EmailOtpRow>("SELECT * FROM email_otp_codes WHERE email = ?", [email]);
      if (!row) fail("Request a code before continuing.", "OTP_REQUIRED");
      if (Date.now() > row.expires_at) {
        await db.run("DELETE FROM email_otp_codes WHERE email = ?", [email]);
        fail("That code has expired. Request a new one.", "OTP_EXPIRED");
      }
      if (row.attempts >= config.otp.maxAttempts) {
        fail("Too many incorrect attempts. Request a new code.", "TOO_MANY_ATTEMPTS", 429);
      }
      if (!safeEqualHex(row.code_hash, hashOtp(config.jwtSecret, email, code))) {
        await db.run("UPDATE email_otp_codes SET attempts = attempts + 1 WHERE email = ?", [email]);
        fail(OTP_ERROR, "INVALID_OTP");
      }
      // One-time use.
      await db.run("DELETE FROM email_otp_codes WHERE email = ?", [email]);
    }

    const user = await db.get<UserRow>("SELECT * FROM users WHERE email = ?", [email]);
    if (user) {
      res.json({ status: "AUTHENTICATED", token: signAuthToken(config, user.id), user: userToJson(user) });
      return;
    }
    res.json({ status: "NEEDS_PROFILE", signupToken: signSignupToken(config, email) });
  });

  router.post("/signup/complete", async (req, res) => {
    const body = bodyOf(req);
    const email = verifySignupToken(config, str(body.signupToken));
    const name = str(body.name).trim();
    if (name.length < 2) fail("Please enter your full name.");
    const role = str(body.role);
    if (role !== "CUSTOMER" && role !== "WORKER") {
      fail("Choose whether you want to hire or find work.");
    }
    const rawPhone = str(body.phone);
    if (!isValidNgPhone(rawPhone)) fail(PHONE_ERROR);
    const phone = normalizePhone(rawPhone);

    const existing = await db.get<UserRow>("SELECT * FROM users WHERE email = ?", [email]);
    if (existing) {
      res.json({ token: signAuthToken(config, existing.id), user: userToJson(existing) });
      return;
    }

    const phoneOwner = await db.get<UserRow>("SELECT * FROM users WHERE phone = ?", [phone]);
    if (phoneOwner) {
      fail(
        "That phone number is already linked to another account. Use a different number or log in with your email.",
        "PHONE_IN_USE",
        409
      );
    }

    const user = await db.transaction(async (tx) => {
      const seq = await nextSeq(tx);
      const createdAt = nowIso();
      const row: UserRow = { id: `u_${seq}`, name, email, phone, role: role as Role, created_at: createdAt };
      await tx.run("INSERT INTO users (id, name, email, phone, role, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
        row.id,
        row.name,
        row.email,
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
    res.json({ user: userToJson(user), workerProfile: worker ? await toWorkerMe(db, worker, ctx.payments.names()) : null });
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
