import type { DatabaseSync } from "node:sqlite";
import type { NextFunction, Request, Response } from "express";
import type { Config } from "../config.js";
import type { UserRow } from "../domain/types.js";
import { fail } from "../lib/errors.js";
import { verifyAdminToken, verifyAuthToken } from "../lib/jwt.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow;
      adminEmail?: string;
    }
  }
}

export function requireAuth(config: Config, db: DatabaseSync) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      fail("Please log in to continue.", "UNAUTHORIZED", 401);
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) fail("Please log in to continue.", "UNAUTHORIZED", 401);
    const userId = verifyAuthToken(config, token);
    if (!userId) fail("Your session has expired. Please log in again.", "UNAUTHORIZED", 401);
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | undefined;
    if (!user) fail("Your session has expired. Please log in again.", "UNAUTHORIZED", 401);
    req.user = user;
    next();
  };
}

export function authed(req: Request): UserRow {
  if (!req.user) fail("Please log in to continue.", "UNAUTHORIZED", 401);
  return req.user;
}

// Back-office routes only accept admin tokens; customer/worker tokens are rejected.
export function requireAdmin(config: Config) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      fail("Please log in to continue.", "UNAUTHORIZED", 401);
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) fail("Please log in to continue.", "UNAUTHORIZED", 401);
    const email = verifyAdminToken(config, token);
    if (!email) fail("Your admin session has expired. Please log in again.", "UNAUTHORIZED", 401);
    req.adminEmail = email;
    next();
  };
}
