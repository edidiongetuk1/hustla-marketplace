import { Router } from "express";
import type { AppContext } from "../context.js";
import { todayIso } from "../domain/format.js";
import type { BookingRow, BookingStatus, ReviewDirection } from "../domain/types.js";
import { inTransaction, nextSeq } from "../lib/db.js";
import { fail } from "../lib/errors.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { authed, requireAuth } from "../middleware/auth.js";
import { getWorker, participantBooking, workerOf } from "../services/access.js";
import { toBookingView } from "../services/views.js";

function reloadBooking(db: AppContext["db"], id: string): BookingRow {
  return db.prepare("SELECT * FROM bookings WHERE id = ?").get(id) as unknown as BookingRow;
}

export function bookingsRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config } = ctx;

  router.use(requireAuth(config, db));

  // Customer sends a booking request.
  router.post("/", (req, res) => {
    const user = authed(req);
    if (user.role !== "CUSTOMER") {
      fail("Only customer accounts can send booking requests.", "FORBIDDEN", 403);
    }
    const body = bodyOf(req);
    const worker = getWorker(db, str(body.workerId));
    if (!worker || worker.verification_status !== "VERIFIED" || worker.suspended === 1) {
      fail("This worker is no longer available.", "NOT_FOUND", 404);
    }

    const description = str(body.description).trim();
    if (description.length < 10) fail("Describe the job in at least 10 characters.");
    if (description.length > 800) fail("Keep the job description under 800 characters.");
    const address = str(body.address).trim();
    if (address.length < 5) fail("Enter the full address where the work is needed.");
    const scheduledDate = str(body.scheduledDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) fail("Choose a date for the visit.");
    if (scheduledDate < todayIso()) fail("Choose today or a later date.");
    const scheduledTime = str(body.scheduledTime).trim();
    if (!/^\d{2}:\d{2}$/.test(scheduledTime)) fail("Choose a time for the visit.");

    let budget: number | null = null;
    if (body.budget !== null && body.budget !== undefined) {
      budget = Number(body.budget);
      if (!Number.isFinite(budget) || budget < 500) {
        fail("Enter a budget of at least ₦500, or leave it blank.");
      }
      budget = Math.round(budget);
    }

    const area = str(body.area).trim() || worker.area;
    const booking = inTransaction(db, () => {
      const seq = nextSeq(db);
      const now = nowIso();
      const row: BookingRow = {
        id: `b_${seq}`,
        reference: `HST-${seq}`,
        customer_id: user.id,
        customer_name: user.name,
        customer_phone: user.phone,
        worker_id: worker.id,
        description,
        area,
        address,
        scheduled_date: scheduledDate,
        scheduled_time: scheduledTime,
        customer_budget: budget,
        agreed_price: null,
        status: "REQUESTED",
        created_at: now,
        updated_at: now,
        accepted_at: null,
        started_at: null,
        completed_at: null,
        paid_at: null,
        rated_at: null,
        declined_at: null,
        cancelled_at: null,
        disputed_at: null,
        cancel_reason: null,
        decline_reason: null,
        dispute_reason: null,
        payment_reference: null,
        status_before_dispute: null,
        dispute_outcome: null,
        dispute_note: null,
        resolved_at: null,
      };
      db.prepare(
        `INSERT INTO bookings (
           id, reference, customer_id, customer_name, customer_phone, worker_id, description, area, address,
           scheduled_date, scheduled_time, customer_budget, agreed_price, status, created_at, updated_at,
           accepted_at, started_at, completed_at, paid_at, rated_at, declined_at, cancelled_at, disputed_at,
           cancel_reason, decline_reason, dispute_reason, payment_reference
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        row.id,
        row.reference,
        row.customer_id,
        row.customer_name,
        row.customer_phone,
        row.worker_id,
        row.description,
        row.area,
        row.address,
        row.scheduled_date,
        row.scheduled_time,
        row.customer_budget,
        row.agreed_price,
        row.status,
        row.created_at,
        row.updated_at,
        row.accepted_at,
        row.started_at,
        row.completed_at,
        row.paid_at,
        row.rated_at,
        row.declined_at,
        row.cancelled_at,
        row.disputed_at,
        row.cancel_reason,
        row.decline_reason,
        row.dispute_reason,
        row.payment_reference
      );
      return row;
    });

    res.status(201).json(toBookingView(db, booking, user));
  });

  router.get("/", (req, res) => {
    const user = authed(req);
    const worker = workerOf(db, user);
    const rows =
      user.role === "WORKER" && worker
        ? (db
            .prepare("SELECT * FROM bookings WHERE worker_id = ? ORDER BY created_at DESC, rowid DESC")
            .all(worker.id) as unknown as BookingRow[])
        : (db
            .prepare("SELECT * FROM bookings WHERE customer_id = ? ORDER BY created_at DESC, rowid DESC")
            .all(user.id) as unknown as BookingRow[]);
    res.json(rows.map((booking) => toBookingView(db, booking, user)));
  });

  router.get("/:id", (req, res) => {
    const user = authed(req);
    const { booking } = participantBooking(db, user, String(req.params.id));
    res.json(toBookingView(db, booking, user));
  });

  // Worker accepts a request with a final price.
  router.post("/:id/accept", (req, res) => {
    const user = authed(req);
    const { booking, worker } = participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can respond to this request.", "FORBIDDEN", 403);
    if (booking.status !== "REQUESTED") {
      fail("This request has already been handled.", "INVALID_STATE", 409);
    }
    const price = Number(bodyOf(req).price);
    if (!Number.isFinite(price) || price < 500) fail("Enter a final price of at least ₦500.");
    const now = nowIso();
    db.prepare(
      "UPDATE bookings SET agreed_price = ?, status = 'ACCEPTED', accepted_at = ?, updated_at = ? WHERE id = ?"
    ).run(Math.round(price), now, now, booking.id);
    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  router.post("/:id/decline", (req, res) => {
    const user = authed(req);
    const { booking, worker } = participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can decline this request.", "FORBIDDEN", 403);
    if (booking.status !== "REQUESTED") {
      fail("This request has already been handled.", "INVALID_STATE", 409);
    }
    const reason = str(bodyOf(req).reason).trim() || null;
    const now = nowIso();
    db.prepare(
      "UPDATE bookings SET status = 'DECLINED', declined_at = ?, decline_reason = ?, updated_at = ? WHERE id = ?"
    ).run(now, reason, now, booking.id);
    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  router.post("/:id/start", (req, res) => {
    const user = authed(req);
    const { booking, worker } = participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can start the job.", "FORBIDDEN", 403);
    if (booking.status !== "ACCEPTED") {
      fail("Accept the request before starting the job.", "INVALID_STATE", 409);
    }
    const now = nowIso();
    db.prepare("UPDATE bookings SET status = 'IN_PROGRESS', started_at = ?, updated_at = ? WHERE id = ?").run(
      now,
      now,
      booking.id
    );
    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  router.post("/:id/complete", (req, res) => {
    const user = authed(req);
    const { booking, worker } = participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can mark the job complete.", "FORBIDDEN", 403);
    if (booking.status !== "IN_PROGRESS") {
      fail("Start the job before marking it complete.", "INVALID_STATE", 409);
    }
    const now = nowIso();
    db.prepare("UPDATE bookings SET status = 'COMPLETED', completed_at = ?, updated_at = ? WHERE id = ?").run(
      now,
      now,
      booking.id
    );
    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  router.post("/:id/cancel", (req, res) => {
    const user = authed(req);
    const { booking } = participantBooking(db, user, String(req.params.id));
    if (booking.customer_id !== user.id) fail("Only the customer can cancel this booking.", "FORBIDDEN", 403);
    if (booking.status !== "REQUESTED" && booking.status !== "ACCEPTED") {
      fail("This booking can no longer be cancelled here. Report a problem instead.", "INVALID_STATE", 409);
    }
    const reason = str(bodyOf(req).reason).trim() || null;
    const now = nowIso();
    db.prepare(
      "UPDATE bookings SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ?"
    ).run(now, reason, now, booking.id);
    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  router.post("/:id/dispute", (req, res) => {
    const user = authed(req);
    const { booking } = participantBooking(db, user, String(req.params.id));
    const text = str(bodyOf(req).reason).trim();
    if (text.length < 5) fail("Tell us what went wrong (at least 5 characters).");
    const allowed: BookingStatus[] = ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "PAID", "RATED"];
    if (!allowed.includes(booking.status)) {
      fail("This booking can't be reported right now.", "INVALID_STATE", 409);
    }
    const now = nowIso();
    db.prepare(
      `UPDATE bookings
       SET status = 'DISPUTED', status_before_dispute = ?, disputed_at = ?, dispute_reason = ?,
           dispute_outcome = NULL, dispute_note = NULL, resolved_at = NULL, updated_at = ?
       WHERE id = ?`
    ).run(booking.status, now, text.slice(0, 1000), now, booking.id);
    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  // Two-sided rating, only after the job has been paid for. One review per side per booking.
  router.post("/:id/rate", (req, res) => {
    const user = authed(req);
    const { booking, worker } = participantBooking(db, user, String(req.params.id));
    const body = bodyOf(req);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      fail("Choose a rating from 1 to 5 stars.");
    }
    const comment = str(body.comment).trim();
    if (comment.length > 500) fail("Keep your review under 500 characters.");
    if (!booking.paid_at || (booking.status !== "PAID" && booking.status !== "RATED")) {
      fail("You can rate after the job has been paid for.", "INVALID_STATE", 409);
    }

    const viewerIsWorker = worker.user_id === user.id;
    const direction: ReviewDirection = viewerIsWorker ? "WORKER_TO_CUSTOMER" : "CUSTOMER_TO_WORKER";
    const existing = db
      .prepare("SELECT id FROM reviews WHERE booking_id = ? AND direction = ?")
      .get(booking.id, direction) as { id: string } | undefined;
    if (existing) fail("You have already rated this job.", "ALREADY_RATED", 409);

    inTransaction(db, () => {
      const seq = nextSeq(db);
      const now = nowIso();
      db.prepare(
        `INSERT INTO reviews (id, booking_id, worker_id, author_id, author_name, rating, comment, direction, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `rev_${seq}`,
        booking.id,
        booking.worker_id,
        viewerIsWorker ? worker.id : user.id,
        viewerIsWorker ? worker.name : user.name,
        rating,
        comment,
        direction,
        now
      );
      if (!viewerIsWorker && booking.status === "PAID") {
        db.prepare("UPDATE bookings SET status = 'RATED', rated_at = ?, updated_at = ? WHERE id = ?").run(
          now,
          now,
          booking.id
        );
      } else {
        db.prepare("UPDATE bookings SET updated_at = ? WHERE id = ?").run(now, booking.id);
      }
    });

    res.json(toBookingView(db, reloadBooking(db, booking.id), user));
  });

  return router;
}
