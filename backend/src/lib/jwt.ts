import jwt from "jsonwebtoken";
import type { Config } from "../config.js";
import { fail } from "./errors.js";

const AUTH_TOKEN_TTL = "30d";
const SIGNUP_TOKEN_TTL = "30m";
const ADMIN_TOKEN_TTL = "12h";

interface AuthTokenPayload {
  typ: "auth";
  sub: string;
}

interface SignupTokenPayload {
  typ: "signup";
  phone: string;
}

interface AdminTokenPayload {
  typ: "admin";
  sub: string;
}

export function signAuthToken(config: Config, userId: string): string {
  const payload: AuthTokenPayload = { typ: "auth", sub: userId };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: AUTH_TOKEN_TTL, algorithm: "HS256" });
}

export function signSignupToken(config: Config, phone: string): string {
  const payload: SignupTokenPayload = { typ: "signup", phone };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: SIGNUP_TOKEN_TTL, algorithm: "HS256" });
}

export function verifyAuthToken(config: Config, token: string): string | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (typeof decoded === "object" && decoded !== null && (decoded as { typ?: unknown }).typ === "auth") {
      const sub = (decoded as { sub?: unknown }).sub;
      return typeof sub === "string" ? sub : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function signAdminToken(config: Config, email: string): string {
  const payload: AdminTokenPayload = { typ: "admin", sub: email };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: ADMIN_TOKEN_TTL, algorithm: "HS256" });
}

export function verifyAdminToken(config: Config, token: string): string | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (typeof decoded === "object" && decoded !== null && (decoded as { typ?: unknown }).typ === "admin") {
      const sub = (decoded as { sub?: unknown }).sub;
      return typeof sub === "string" ? sub : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function verifySignupToken(config: Config, token: string): string {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (typeof decoded === "object" && decoded !== null && (decoded as { typ?: unknown }).typ === "signup") {
      const phone = (decoded as { phone?: unknown }).phone;
      if (typeof phone === "string" && phone.length > 0) return phone;
    }
  } catch {
    // fall through to the uniform error below
  }
  fail("Your sign-up session expired. Request a new code.", "SIGNUP_EXPIRED");
}
