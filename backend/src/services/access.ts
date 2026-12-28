import type { DatabaseSync } from "node:sqlite";
import type { BookingRow, UserRow, WorkerRow } from "../domain/types.js";
import { fail } from "../lib/errors.js";

export function workerOf(db: DatabaseSync, user: UserRow): WorkerRow | null {
  const row = db.prepare("SELECT * FROM workers WHERE user_id = ?").get(user.id) as WorkerRow | undefined;
  return row ?? null;
}

export function getWorker(db: DatabaseSync, id: string): WorkerRow | null {
  const row = db.prepare("SELECT * FROM workers WHERE id = ?").get(id) as WorkerRow | undefined;
  return row ?? null;
}

export function requireWorker(db: DatabaseSync, user: UserRow): WorkerRow {
  const worker = workerOf(db, user);
  if (user.role !== "WORKER" || !worker) {
    fail("This area is only available to worker accounts.", "FORBIDDEN", 403);
  }
  return worker;
}

export function participantBooking(
  db: DatabaseSync,
  user: UserRow,
  id: string
): { booking: BookingRow; worker: WorkerRow } {
  const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(id) as BookingRow | undefined;
  if (!booking) fail("We couldn't find that booking.", "NOT_FOUND", 404);
  const worker = getWorker(db, booking.worker_id);
  if (!worker) fail("We couldn't find that booking.", "NOT_FOUND", 404);
  const isCustomer = booking.customer_id === user.id;
  const isWorker = worker.user_id === user.id;
  if (!isCustomer && !isWorker) fail("You don't have access to this booking.", "FORBIDDEN", 403);
  return { booking, worker };
}
