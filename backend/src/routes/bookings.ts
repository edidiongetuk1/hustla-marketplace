import { Router } from "express";
import type { AppContext } from "../context.js";
import { todayIso } from "../domain/format.js";
import type { BookingRow, BookingStatus, ReviewDirection } from "../domain/types.js";
import type { Db } from "../db/adapter.js";
import { nextSeq } from "../lib/db.js";
import { fail } from "../lib/errors.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { authed, requireAuth } from "../middleware/auth.js";
import { getWorker, participantBooking, workerOf } from "../services/access.js";
import { toBookingView } from "../services/views.js";

async function reloadBooking(db: Db, id: string): Promise<BookingRow> {
  return (await db.get<BookingRow>("SELECT * FROM bookings WHERE id = ?", [id])) as BookingRow;
}

export function bookingsRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config } = ctx;

  router.use(requireAuth(config, db));

  // Customer sends a booking request.
  router.post("/", async (req, res) => {
    const user = authed(req);
    if (user.role !== "CUSTOMER") {
      fail("Only customer accounts can send booking requests.", "FORBIDDEN", 403);
    }
    const body = bodyOf(req);
    const worker = await getWorker(db, str(body.workerId));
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

    let lat: number | null = null;
    let lng: number | null = null;
    const hasLat = body.lat !== null && body.lat !== undefined;
    const hasLng = body.lng !== null && body.lng !== undefined;
    if (hasLat || hasLng) {
      lat = Number(body.lat);
      lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        fail("The location pin is invalid. Drag the pin again or leave it off.");
      }
      lat = Math.round(lat * 1e6) / 1e6;
      lng = Math.round(lng * 1e6) / 1e6;
    }

    const booking = await db.transaction(async (tx) => {
      const seq = await nextSeq(tx);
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
        lat,
        lng,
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
      await tx.run(
        `INSERT INTO bookings (
           id, reference, customer_id, customer_name, customer_phone, worker_id, description, area, address, lat, lng,
           scheduled_date, scheduled_time, customer_budget, agreed_price, status, created_at, updated_at,
           accepted_at, started_at, completed_at, paid_at, rated_at, declined_at, cancelled_at, disputed_at,
           cancel_reason, decline_reason, dispute_reason, payment_reference
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.id,
          row.reference,
          row.customer_id,
          row.customer_name,
          row.customer_phone,
          row.worker_id,
          row.description,
          row.area,
          row.address,
          row.lat,
          row.lng,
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
          row.payment_reference,
        ]
      );
      return row;
    });

    res.status(201).json(await toBookingView(db, booking, user));
  });

  router.get("/", async (req, res) => {
    const user = authed(req);
    const worker = await workerOf(db, user);
    const rows =
      user.role === "WORKER" && worker
        ? await db.all<BookingRow>("SELECT * FROM bookings WHERE worker_id = ? ORDER BY created_at DESC", [
            worker.id,
          ])
        : await db.all<BookingRow>("SELECT * FROM bookings WHERE customer_id = ? ORDER BY created_at DESC", [
            user.id,
          ]);
    res.json(await Promise.all(rows.map((booking) => toBookingView(db, booking, user))));
  });

  router.get("/:id", async (req, res) => {
    const user = authed(req);
    const { booking } = await participantBooking(db, user, String(req.params.id));
    res.json(await toBookingView(db, booking, user));
  });

  // Worker accepts a request with a final price.
  router.post("/:id/accept", async (req, res) => {
    const user = authed(req);
    const { booking, worker } = await participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can respond to this request.", "FORBIDDEN", 403);
    if (booking.status !== "REQUESTED") {
      fail("This request has already been handled.", "INVALID_STATE", 409);
    }
    const price = Number(bodyOf(req).price);
    if (!Number.isFinite(price) || price < 500) fail("Enter a final price of at least ₦500.");
    const now = nowIso();
    await db.run(
      "UPDATE bookings SET agreed_price = ?, status = 'ACCEPTED', accepted_at = ?, updated_at = ? WHERE id = ?",
      [Math.round(price), now, now, booking.id]
    );
    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  router.post("/:id/decline", async (req, res) => {
    const user = authed(req);
    const { booking, worker } = await participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can decline this request.", "FORBIDDEN", 403);
    if (booking.status !== "REQUESTED") {
      fail("This request has already been handled.", "INVALID_STATE", 409);
    }
    const reason = str(bodyOf(req).reason).trim() || null;
    const now = nowIso();
    await db.run(
      "UPDATE bookings SET status = 'DECLINED', declined_at = ?, decline_reason = ?, updated_at = ? WHERE id = ?",
      [now, reason, now, booking.id]
    );
    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  router.post("/:id/start", async (req, res) => {
    const user = authed(req);
    const { booking, worker } = await participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can start the job.", "FORBIDDEN", 403);
    if (booking.status !== "ACCEPTED") {
      fail("Accept the request before starting the job.", "INVALID_STATE", 409);
    }
    const now = nowIso();
    await db.run("UPDATE bookings SET status = 'IN_PROGRESS', started_at = ?, updated_at = ? WHERE id = ?", [
      now,
      now,
      booking.id,
    ]);
    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  router.post("/:id/complete", async (req, res) => {
    const user = authed(req);
    const { booking, worker } = await participantBooking(db, user, String(req.params.id));
    if (worker.user_id !== user.id) fail("Only the worker can mark the job complete.", "FORBIDDEN", 403);
    if (booking.status !== "IN_PROGRESS") {
      fail("Start the job before marking it complete.", "INVALID_STATE", 409);
    }
    const now = nowIso();
    await db.run("UPDATE bookings SET status = 'COMPLETED', completed_at = ?, updated_at = ? WHERE id = ?", [
      now,
      now,
      booking.id,
    ]);
    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  router.post("/:id/cancel", async (req, res) => {
    const user = authed(req);
    const { booking } = await participantBooking(db, user, String(req.params.id));
    if (booking.customer_id !== user.id) fail("Only the customer can cancel this booking.", "FORBIDDEN", 403);
    if (booking.status !== "REQUESTED" && booking.status !== "ACCEPTED") {
      fail("This booking can no longer be cancelled here. Report a problem instead.", "INVALID_STATE", 409);
    }
    const reason = str(bodyOf(req).reason).trim() || null;
    const now = nowIso();
    await db.run(
      "UPDATE bookings SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ?",
      [now, reason, now, booking.id]
    );
    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  router.post("/:id/dispute", async (req, res) => {
    const user = authed(req);
    const { booking } = await participantBooking(db, user, String(req.params.id));
    const text = str(bodyOf(req).reason).trim();
    if (text.length < 5) fail("Tell us what went wrong (at least 5 characters).");
    const allowed: BookingStatus[] = ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "PAID", "RATED"];
    if (!allowed.includes(booking.status)) {
      fail("This booking can't be reported right now.", "INVALID_STATE", 409);
    }
    const now = nowIso();
    await db.run(
      `UPDATE bookings
       SET status = 'DISPUTED', status_before_dispute = ?, disputed_at = ?, dispute_reason = ?,
           dispute_outcome = NULL, dispute_note = NULL, resolved_at = NULL, updated_at = ?
       WHERE id = ?`,
      [booking.status, now, text.slice(0, 1000), now, booking.id]
    );
    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  // Two-sided rating, only after the job has been paid for. One review per side per booking.
  router.post("/:id/rate", async (req, res) => {
    const user = authed(req);
    const { booking, worker } = await participantBooking(db, user, String(req.params.id));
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
    const existing = await db.get<{ id: string }>(
      "SELECT id FROM reviews WHERE booking_id = ? AND direction = ?",
      [booking.id, direction]
    );
    if (existing) fail("You have already rated this job.", "ALREADY_RATED", 409);

    await db.transaction(async (tx) => {
      const seq = await nextSeq(tx);
      const now = nowIso();
      await tx.run(
        `INSERT INTO reviews (id, booking_id, worker_id, author_id, author_name, rating, comment, direction, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `rev_${seq}`,
          booking.id,
          booking.worker_id,
          viewerIsWorker ? worker.id : user.id,
          viewerIsWorker ? worker.name : user.name,
          rating,
          comment,
          direction,
          now,
        ]
      );
      if (!viewerIsWorker && booking.status === "PAID") {
        await tx.run("UPDATE bookings SET status = 'RATED', rated_at = ?, updated_at = ? WHERE id = ?", [
          now,
          now,
          booking.id,
        ]);
      } else {
        await tx.run("UPDATE bookings SET updated_at = ? WHERE id = ?", [now, booking.id]);
      }
    });

    res.json(await toBookingView(db, await reloadBooking(db, booking.id), user));
  });

  return router;
}
