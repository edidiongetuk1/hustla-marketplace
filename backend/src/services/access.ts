import type { Db } from "../db/adapter.js";
import type { BookingRow, UserRow, WorkerRow } from "../domain/types.js";
import { fail } from "../lib/errors.js";

export async function workerOf(db: Db, user: UserRow): Promise<WorkerRow | null> {
  const row = await db.get<WorkerRow>("SELECT * FROM workers WHERE user_id = ?", [user.id]);
  return row ?? null;
}

export async function getWorker(db: Db, id: string): Promise<WorkerRow | null> {
  const row = await db.get<WorkerRow>("SELECT * FROM workers WHERE id = ?", [id]);
  return row ?? null;
}

export async function requireWorker(db: Db, user: UserRow): Promise<WorkerRow> {
  const worker = await workerOf(db, user);
  if (user.role !== "WORKER" || !worker) {
    fail("This area is only available to worker accounts.", "FORBIDDEN", 403);
  }
  return worker;
}

export async function participantBooking(
  db: Db,
  user: UserRow,
  id: string
): Promise<{ booking: BookingRow; worker: WorkerRow }> {
  const booking = await db.get<BookingRow>("SELECT * FROM bookings WHERE id = ?", [id]);
  if (!booking) fail("We couldn't find that booking.", "NOT_FOUND", 404);
  const worker = await getWorker(db, booking.worker_id);
  if (!worker) fail("We couldn't find that booking.", "NOT_FOUND", 404);
  const isCustomer = booking.customer_id === user.id;
  const isWorker = worker.user_id === user.id;
  if (!isCustomer && !isWorker) fail("You don't have access to this booking.", "FORBIDDEN", 403);
  return { booking, worker };
}
