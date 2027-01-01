import crypto from "node:crypto";
import { Router, type Request } from "express";
import type { AppContext } from "../context.js";
import type { Db } from "../db/adapter.js";
import { commissionFor } from "../domain/money.js";
import { tradeName } from "../domain/trades.js";
import type {
  AdminBooking,
  AdminPayment,
  AdminPaymentsResult,
  AdminStats,
  AdminVerification,
  AdminWorker,
  BookingRow,
  BookingStatus,
  DisputeOutcome,
  IdType,
  PaymentRow,
  VerificationRow,
  WorkerRow,
} from "../domain/types.js";
import { fail } from "../lib/errors.js";
import { signAdminToken } from "../lib/jwt.js";
import { RateLimiter, clientIp } from "../lib/rate-limit.js";
import { bodyOf, queryStr, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { requireAdmin } from "../middleware/auth.js";
import { getWorker } from "../services/access.js";
import { computeJobsCompleted, computeRating } from "../services/views.js";

const BOOKING_STATUSES: BookingStatus[] = [
  "REQUESTED",
  "ACCEPTED",
  "IN_PROGRESS",
  "COMPLETED",
  "PAID",
  "RATED",
  "DECLINED",
  "CANCELLED",
  "DISPUTED",
];
const ACTIVE_STATUSES: BookingStatus[] = ["REQUESTED", "ACCEPTED", "IN_PROGRESS"];
const RESTORABLE_STATUSES: BookingStatus[] = ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "PAID", "RATED"];
const VERIFICATION_STATUSES = ["PENDING", "VERIFIED", "REJECTED", "ALL"];
const WORKER_STATUSES = ["ALL", "UNVERIFIED", "PENDING", "VERIFIED", "REJECTED"];
const PAYMENT_STATUSES = ["all", "pending", "paid", "failed", "abandoned"];
const OUTCOMES: DisputeOutcome[] = ["CUSTOMER", "WORKER", "DISMISSED"];

// Constant-time comparison so the login response time does not leak credential length/prefix.
function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function parseVerificationId(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) fail("We couldn't find that verification.", "NOT_FOUND", 404);
  return id;
}

async function toAdminVerification(db: Db, id: number): Promise<AdminVerification | undefined> {
  const row = await db.get<
    VerificationRow & {
      worker_name: string;
      worker_trade: string;
      worker_area: string;
      worker_phone: string | null;
    }
  >(
    `SELECT v.*, w.name AS worker_name, w.trade_id AS worker_trade, w.area AS worker_area, u.phone AS worker_phone
       FROM verifications v
       JOIN workers w ON w.id = v.worker_id
       LEFT JOIN users u ON u.id = w.user_id
       WHERE v.id = ?`,
    [id]
  );
  if (!row) return undefined;
  return {
    id: row.id,
    workerId: row.worker_id,
    workerName: row.worker_name,
    workerPhone: row.worker_phone ?? null,
    tradeId: row.worker_trade,
    tradeName: tradeName(row.worker_trade),
    area: row.worker_area,
    idType: row.id_type as IdType,
    status: row.status,
    note: row.note,
    hasDocument: row.document_ref !== null && row.status === "PENDING",
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };
}

async function toAdminWorker(db: Db, worker: WorkerRow, phone: string | null): Promise<AdminWorker> {
  const rating = await computeRating(db, worker.id);
  return {
    id: worker.id,
    name: worker.name,
    phone,
    tradeId: worker.trade_id,
    tradeName: tradeName(worker.trade_id),
    area: worker.area,
    rateFrom: worker.rate_from,
    available: worker.available === 1,
    suspended: worker.suspended === 1,
    verificationStatus: worker.verification_status,
    verificationNote: worker.verification_note,
    onboardingComplete: worker.onboarding_complete === 1,
    memberSince: worker.member_since,
    rating: rating.avg,
    ratingsCount: rating.count,
    jobsCompleted: await computeJobsCompleted(db, worker),
  };
}

async function toAdminBooking(db: Db, booking: BookingRow): Promise<AdminBooking> {
  const worker = await db.get<{ name: string; trade_id: string }>(
    "SELECT name, trade_id FROM workers WHERE id = ?",
    [booking.worker_id]
  );
  const payment = await db.get<{ status: PaymentRow["status"] }>(
    "SELECT status FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1",
    [booking.id]
  );
  const price = booking.agreed_price;
  const commission = price != null ? commissionFor(price) : null;
  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    customerName: booking.customer_name,
    customerPhone: booking.customer_phone,
    workerId: booking.worker_id,
    workerName: worker?.name ?? "Worker",
    workerTradeName: worker ? tradeName(worker.trade_id) : "",
    description: booking.description,
    area: booking.area,
    address: booking.address,
    scheduledDate: booking.scheduled_date,
    scheduledTime: booking.scheduled_time,
    customerBudget: booking.customer_budget,
    agreedPrice: price,
    commission,
    workerPayout: commission != null && price != null ? price - commission : null,
    createdAt: booking.created_at,
    updatedAt: booking.updated_at,
    acceptedAt: booking.accepted_at,
    startedAt: booking.started_at,
    completedAt: booking.completed_at,
    paidAt: booking.paid_at,
    ratedAt: booking.rated_at,
    declinedAt: booking.declined_at,
    cancelledAt: booking.cancelled_at,
    disputedAt: booking.disputed_at,
    disputeReason: booking.dispute_reason,
    statusBeforeDispute: booking.status_before_dispute,
    disputeOutcome: booking.dispute_outcome,
    disputeNote: booking.dispute_note,
    resolvedAt: booking.resolved_at,
    cancelReason: booking.cancel_reason,
    declineReason: booking.decline_reason,
    paymentReference: booking.payment_reference,
    paymentStatus: payment?.status ?? null,
  };
}

export function adminRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config, storage } = ctx;

  // --- Login (public) ---
  const loginLimiter = new RateLimiter(10, 15 * 60 * 1000);
  router.post("/login", (req, res) => {
    const limit = loginLimiter.hit(clientIp(req));
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      fail("Too many login attempts. Please wait a few minutes and try again.", "TOO_MANY_REQUESTS", 429);
    }
    const body = bodyOf(req);
    const email = str(body.email).trim().toLowerCase();
    const password = str(body.password);
    if (!email || !password) fail("Enter your email and password.");
    const emailOk = safeEqual(email, config.admin.email.toLowerCase());
    const passwordOk = safeEqual(password, config.admin.password);
    if (!emailOk || !passwordOk) {
      fail("Incorrect email or password.", "INVALID_CREDENTIALS", 401);
    }
    res.json({ token: signAdminToken(config, email), email: config.admin.email, expiresInSeconds: 12 * 60 * 60 });
  });

  router.use(requireAdmin(config));

  router.get("/me", (req, res) => {
    res.json({ email: req.adminEmail });
  });

  // --- Overview ---
  router.get("/stats", async (_req, res) => {
    const userRows = await db.all<{ role: string; count: number }>(
      "SELECT role, COUNT(*) AS count FROM users GROUP BY role"
    );
    const customers = userRows.find((r) => r.role === "CUSTOMER")?.count ?? 0;
    const workerUsers = userRows.find((r) => r.role === "WORKER")?.count ?? 0;

    const workerRow = await db.get<{
      total: number;
      unverified: number | null;
      pending: number | null;
      verified: number | null;
      rejected: number | null;
      suspended: number | null;
    }>(
      `SELECT COUNT(*) AS total,
                SUM(CASE WHEN verification_status = 'UNVERIFIED' THEN 1 ELSE 0 END) AS unverified,
                SUM(CASE WHEN verification_status = 'PENDING' THEN 1 ELSE 0 END) AS pending,
                SUM(CASE WHEN verification_status = 'VERIFIED' THEN 1 ELSE 0 END) AS verified,
                SUM(CASE WHEN verification_status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
                SUM(CASE WHEN suspended THEN 1 ELSE 0 END) AS suspended
         FROM workers`
    );

    const bookingRows = await db.all<{ status: BookingStatus; count: number }>(
      "SELECT status, COUNT(*) AS count FROM bookings GROUP BY status"
    );
    const byStatus = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
    for (const row of bookingRows) byStatus[row.status] = row.count;
    const totalBookings = bookingRows.reduce((sum, r) => sum + r.count, 0);

    const money = await db.get<{
      collected: number;
      commission: number;
      payouts: number;
      paidCount: number;
      pendingCount: number;
    }>(
      `SELECT COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS collected,
                COALESCE(SUM(CASE WHEN status = 'paid' THEN commission ELSE 0 END), 0) AS commission,
                COALESCE(SUM(CASE WHEN status = 'paid' THEN payout ELSE 0 END), 0) AS payouts,
                COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END), 0) AS "paidCount",
                COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS "pendingCount"
         FROM payments`
    );

    const pendingVerifications = (
      await db.get<{ count: number }>("SELECT COUNT(*) AS count FROM verifications WHERE status = 'PENDING'")
    )?.count ?? 0;
    const openDisputes = (
      await db.get<{ count: number }>(
        "SELECT COUNT(*) AS count FROM bookings WHERE status = 'DISPUTED' AND resolved_at IS NULL"
      )
    )?.count ?? 0;

    const stats: AdminStats = {
      users: { total: customers + workerUsers, customers, workers: workerUsers },
      workers: {
        total: workerRow?.total ?? 0,
        unverified: workerRow?.unverified ?? 0,
        pending: workerRow?.pending ?? 0,
        verified: workerRow?.verified ?? 0,
        rejected: workerRow?.rejected ?? 0,
        suspended: workerRow?.suspended ?? 0,
      },
      bookings: {
        total: totalBookings,
        active: ACTIVE_STATUSES.reduce((sum, s) => sum + byStatus[s], 0),
        byStatus,
      },
      money: money ?? { collected: 0, commission: 0, payouts: 0, paidCount: 0, pendingCount: 0 },
      pendingVerifications,
      openDisputes,
    };
    res.json(stats);
  });

  // --- ID verification review queue ---

  router.get("/verifications", async (req, res) => {
    const status = queryStr(req.query.status).toUpperCase() || "PENDING";
    if (!VERIFICATION_STATUSES.includes(status)) fail("Unknown verification status.");
    const rows = await db.all<{ id: number }>(
      `SELECT v.id FROM verifications v
         WHERE (? = 'ALL' OR v.status = ?)
         ORDER BY CASE WHEN v.status = 'PENDING' THEN 0 ELSE 1 END, v.id DESC
         LIMIT 200`,
      [status, status]
    );
    const resolved = await Promise.all(rows.map((row) => toAdminVerification(db, row.id)));
    const verifications = resolved.filter((v): v is AdminVerification => !!v);
    res.json({ verifications });
  });

  // The ID photo is streamed only to an authenticated admin and only while the review is pending.
  router.get("/verifications/:id/document", async (req, res) => {
    const id = parseVerificationId(req);
    const row = await db.get<VerificationRow>("SELECT * FROM verifications WHERE id = ?", [id]);
    if (!row) fail("We couldn't find that verification.", "NOT_FOUND", 404);
    const doc = await storage.readPrivateRef(row.document_ref);
    if (!doc) fail("That ID document is no longer available.", "NOT_FOUND", 404);
    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="id-document-${row.id}.${doc.filename.split(".").pop()}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(doc.buffer);
  });

  router.post("/verifications/:id/approve", async (req, res) => {
    const id = parseVerificationId(req);
    const row = await db.get<VerificationRow>("SELECT * FROM verifications WHERE id = ?", [id]);
    if (!row) fail("We couldn't find that verification.", "NOT_FOUND", 404);
    if (row.status !== "PENDING") fail("This verification has already been decided.", "INVALID_STATE", 409);
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run(
        "UPDATE verifications SET status = 'VERIFIED', note = NULL, document_ref = NULL, reviewed_at = ? WHERE id = ?",
        [now, row.id]
      );
      await tx.run("UPDATE workers SET verification_status = 'VERIFIED', verification_note = NULL WHERE id = ?", [
        row.worker_id,
      ]);
    });
    await storage.removeRef(row.document_ref);
    res.json(await toAdminVerification(db, row.id));
  });

  router.post("/verifications/:id/reject", async (req, res) => {
    const id = parseVerificationId(req);
    const row = await db.get<VerificationRow>("SELECT * FROM verifications WHERE id = ?", [id]);
    if (!row) fail("We couldn't find that verification.", "NOT_FOUND", 404);
    if (row.status !== "PENDING") fail("This verification has already been decided.", "INVALID_STATE", 409);
    const note = str(bodyOf(req).note).trim();
    if (note.length < 3) fail("Add a short reason so the worker knows what to fix.");
    if (note.length > 300) fail("Keep the reason under 300 characters.");
    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run(
        "UPDATE verifications SET status = 'REJECTED', note = ?, document_ref = NULL, reviewed_at = ? WHERE id = ?",
        [note, now, row.id]
      );
      await tx.run("UPDATE workers SET verification_status = 'REJECTED', verification_note = ? WHERE id = ?", [
        note,
        row.worker_id,
      ]);
    });
    await storage.removeRef(row.document_ref);
    res.json(await toAdminVerification(db, row.id));
  });

  // --- Disputes ---
  // Outcomes: CUSTOMER -> booking cancelled (refund handled manually), WORKER / DISMISSED -> booking
  // restored to the status it had before it was reported.

  router.get("/disputes", async (req, res) => {
    const filter = queryStr(req.query.status).toLowerCase() || "open";
    if (!["open", "resolved", "all"].includes(filter)) fail("Unknown dispute filter.");
    const where =
      filter === "open"
        ? "b.status = 'DISPUTED' AND b.resolved_at IS NULL"
        : filter === "resolved"
          ? "b.disputed_at IS NOT NULL AND b.resolved_at IS NOT NULL"
          : "b.disputed_at IS NOT NULL";
    const rows = await db.all<BookingRow>(
      `SELECT b.* FROM bookings b WHERE ${where} ORDER BY COALESCE(b.resolved_at, b.disputed_at) DESC LIMIT 200`
    );
    res.json({ disputes: await Promise.all(rows.map((row) => toAdminBooking(db, row))) });
  });

  router.post("/disputes/:id/resolve", async (req, res) => {
    const booking = await db.get<BookingRow>("SELECT * FROM bookings WHERE id = ?", [String(req.params.id)]);
    if (!booking) fail("We couldn't find that booking.", "NOT_FOUND", 404);
    if (booking.status !== "DISPUTED" || booking.resolved_at) {
      fail("This dispute has already been resolved.", "INVALID_STATE", 409);
    }
    const body = bodyOf(req);
    const outcome = str(body.outcome).toUpperCase() as DisputeOutcome;
    if (!OUTCOMES.includes(outcome)) fail("Choose an outcome: favour the customer, favour the worker, or dismiss.");
    const note = str(body.note).trim().slice(0, 1000) || null;
    const now = nowIso();
    const previous = booking.status_before_dispute;
    const restored: BookingStatus = previous && RESTORABLE_STATUSES.includes(previous) ? previous : "ACCEPTED";
    await db.transaction(async (tx) => {
      if (outcome === "CUSTOMER") {
        await tx.run(
          `UPDATE bookings
           SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = ?, dispute_outcome = ?, dispute_note = ?,
               resolved_at = ?, updated_at = ?
           WHERE id = ?`,
          [now, "Cancelled after dispute review", outcome, note, now, now, booking.id]
        );
      } else {
        await tx.run(
          `UPDATE bookings SET status = ?, dispute_outcome = ?, dispute_note = ?, resolved_at = ?, updated_at = ?
           WHERE id = ?`,
          [restored, outcome, note, now, now, booking.id]
        );
      }
    });
    const updated = (await db.get<BookingRow>("SELECT * FROM bookings WHERE id = ?", [booking.id])) as BookingRow;
    res.json(await toAdminBooking(db, updated));
  });

  // --- Workers ---

  router.get("/workers", async (req, res) => {
    const status = queryStr(req.query.status).toUpperCase() || "ALL";
    if (!WORKER_STATUSES.includes(status)) fail("Unknown worker status.");
    const q = queryStr(req.query.q).trim().toLowerCase();
    const rows = await db.all<WorkerRow & { phone: string | null }>(
      `SELECT w.*, u.phone AS phone FROM workers w LEFT JOIN users u ON u.id = w.user_id
         WHERE (? = 'ALL' OR w.verification_status = ?)
         ORDER BY CASE w.verification_status WHEN 'PENDING' THEN 0 WHEN 'UNVERIFIED' THEN 1 WHEN 'VERIFIED' THEN 2 ELSE 3 END,
                  LOWER(w.name)`,
      [status, status]
    );
    let workers = await Promise.all(rows.map((row) => toAdminWorker(db, row, row.phone ?? null)));
    if (q) {
      workers = workers.filter((w) =>
        [w.name, w.area, w.tradeName, w.phone ?? ""].join(" ").toLowerCase().includes(q)
      );
    }
    res.json({ workers });
  });

  router.patch("/workers/:id", async (req, res) => {
    const worker = await getWorker(db, String(req.params.id));
    if (!worker) fail("We couldn't find that worker.", "NOT_FOUND", 404);
    const body = bodyOf(req);
    const hasAvailable = typeof body.available === "boolean";
    const hasSuspended = typeof body.suspended === "boolean";
    if (!hasAvailable && !hasSuspended) fail("Nothing to update.");
    await db.transaction(async (tx) => {
      if (hasAvailable) {
        await tx.run("UPDATE workers SET available = ? WHERE id = ?", [body.available, worker.id]);
      }
      if (hasSuspended) {
        await tx.run("UPDATE workers SET suspended = ? WHERE id = ?", [body.suspended, worker.id]);
      }
    });
    const fresh = (await getWorker(db, worker.id)) as WorkerRow;
    const user = fresh.user_id
      ? await db.get<{ phone: string }>("SELECT phone FROM users WHERE id = ?", [fresh.user_id])
      : undefined;
    res.json(await toAdminWorker(db, fresh, user?.phone ?? null));
  });

  // --- Bookings ---

  router.get("/bookings", async (req, res) => {
    const status = queryStr(req.query.status).toUpperCase() || "ALL";
    if (status !== "ALL" && !BOOKING_STATUSES.includes(status as BookingStatus)) {
      fail("Unknown booking status.");
    }
    const q = queryStr(req.query.q).trim().toLowerCase();
    const rows = await db.all<BookingRow>(
      `SELECT * FROM bookings WHERE (? = 'ALL' OR status = ?) ORDER BY created_at DESC LIMIT 500`,
      [status, status]
    );
    let bookings = await Promise.all(rows.map((row) => toAdminBooking(db, row)));
    if (q) {
      bookings = bookings.filter((b) =>
        [b.id, b.reference, b.customerName, b.workerName, b.area, b.description].join(" ").toLowerCase().includes(q)
      );
    }
    res.json({ bookings });
  });

  router.get("/bookings/:id", async (req, res) => {
    const booking = await db.get<BookingRow>("SELECT * FROM bookings WHERE id = ?", [String(req.params.id)]);
    if (!booking) fail("We couldn't find that booking.", "NOT_FOUND", 404);
    res.json(await toAdminBooking(db, booking));
  });

  // --- Payments ledger ---

  router.get("/payments", async (req, res) => {
    const status = queryStr(req.query.status).toLowerCase() || "all";
    if (!PAYMENT_STATUSES.includes(status)) fail("Unknown payment status.");
    const rows = await db.all<
      PaymentRow & { booking_reference: string; customer_name: string; worker_name: string | null }
    >(
      `SELECT p.*, b.reference AS booking_reference, b.customer_name AS customer_name, w.name AS worker_name
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
         LEFT JOIN workers w ON w.id = b.worker_id
         WHERE (? = 'all' OR p.status = ?)
         ORDER BY p.created_at DESC
         LIMIT 500`,
      [status, status]
    );
    const payments: AdminPayment[] = rows.map((row) => ({
      reference: row.reference,
      bookingId: row.booking_id,
      bookingReference: row.booking_reference,
      customerName: row.customer_name,
      workerName: row.worker_name ?? "Worker",
      amount: row.amount,
      commission: row.commission,
      payout: row.payout,
      status: row.status,
      provider: row.provider,
      createdAt: row.created_at,
      paidAt: row.paid_at,
    }));
    const totals = await db.get<{ collected: number; commission: number; payouts: number }>(
      `SELECT COALESCE(SUM(amount), 0) AS collected, COALESCE(SUM(commission), 0) AS commission,
                COALESCE(SUM(payout), 0) AS payouts
         FROM payments WHERE status = 'paid'`
    );
    const result: AdminPaymentsResult = {
      payments,
      totals: totals ?? { collected: 0, commission: 0, payouts: 0 },
    };
    res.json(result);
  });

  return router;
}
