import type { DatabaseSync } from "node:sqlite";
import { findArea, haversineKm } from "../domain/areas.js";
import { commissionFor, payoutFor } from "../domain/money.js";
import { tradeName } from "../domain/trades.js";
import type {
  Booking,
  BookingRow,
  PortfolioItem,
  Review,
  ReviewRow,
  Role,
  User,
  UserRow,
  WorkerMe,
  WorkerProfile,
  WorkerRow,
  WorkerSummary,
} from "../domain/types.js";

export function userToJson(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function reviewToJson(row: ReviewRow): Review {
  return {
    id: row.id,
    bookingId: row.booking_id ?? "",
    workerId: row.worker_id,
    authorId: row.author_id,
    authorName: row.author_name,
    rating: row.rating,
    comment: row.comment,
    direction: row.direction,
    createdAt: row.created_at,
  };
}

export function parsePortfolio(raw: string): PortfolioItem[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PortfolioItem => !!item && typeof item === "object");
  } catch {
    return [];
  }
}

export function computeRating(db: DatabaseSync, workerId: string): { avg: number | null; count: number } {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS count, AVG(rating) AS avg FROM reviews WHERE worker_id = ? AND direction = 'CUSTOMER_TO_WORKER'"
    )
    .get(workerId) as { count: number; avg: number | null };
  if (!row || row.count === 0 || row.avg === null) return { avg: null, count: 0 };
  return { avg: Math.round(row.avg * 10) / 10, count: row.count };
}

export function countPaidBookings(db: DatabaseSync, workerId: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM bookings WHERE worker_id = ? AND paid_at IS NOT NULL")
    .get(workerId) as { count: number };
  return row.count;
}

export function computeJobsCompleted(db: DatabaseSync, worker: WorkerRow): number {
  return worker.jobs_completed_base + countPaidBookings(db, worker.id);
}

function cityOf(areaName: string): string {
  return findArea(areaName)?.city ?? "Lagos";
}

function distanceTo(worker: WorkerRow, lat: number, lng: number): number {
  return Math.round(haversineKm(lat, lng, worker.lat, worker.lng) * 10) / 10;
}

export function toSummary(
  db: DatabaseSync,
  worker: WorkerRow,
  center?: { lat: number; lng: number }
): WorkerSummary {
  const rating = computeRating(db, worker.id);
  return {
    id: worker.id,
    name: worker.name,
    tradeId: worker.trade_id,
    tradeName: tradeName(worker.trade_id),
    bio: worker.bio,
    area: worker.area,
    city: cityOf(worker.area),
    lat: worker.lat,
    lng: worker.lng,
    distanceKm: center ? distanceTo(worker, center.lat, center.lng) : null,
    rateFrom: worker.rate_from,
    rating: rating.avg,
    ratingsCount: rating.count,
    jobsCompleted: computeJobsCompleted(db, worker),
    available: worker.available === 1,
    verified: worker.verification_status === "VERIFIED",
    photoUrl: worker.photo_url,
    avatarColor: worker.avatar_color,
  };
}

export function toWorkerProfile(db: DatabaseSync, worker: WorkerRow): WorkerProfile {
  const summary = toSummary(db, worker);
  const reviews = db
    .prepare(
      "SELECT * FROM reviews WHERE worker_id = ? AND direction = 'CUSTOMER_TO_WORKER' ORDER BY created_at DESC"
    )
    .all(worker.id) as unknown as ReviewRow[];
  return {
    ...summary,
    verificationStatus: worker.verification_status,
    portfolio: parsePortfolio(worker.portfolio),
    reviews: reviews.map(reviewToJson),
    memberSince: worker.member_since,
  };
}

export function toWorkerMe(db: DatabaseSync, worker: WorkerRow): WorkerMe {
  const rating = computeRating(db, worker.id);
  const paid = db
    .prepare("SELECT agreed_price, paid_at FROM bookings WHERE worker_id = ? AND paid_at IS NOT NULL")
    .all(worker.id) as unknown as Array<{ agreed_price: number | null; paid_at: string }>;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const monthPaid = paid.filter((b) => new Date(b.paid_at).getTime() >= monthStart);
  const earnings = monthPaid.reduce((sum, b) => sum + payoutFor(b.agreed_price ?? 0), 0);
  const onboarded = worker.onboarding_complete === 1;
  return {
    tradeId: onboarded ? worker.trade_id : null,
    bio: worker.bio,
    area: worker.area,
    lat: onboarded ? worker.lat : null,
    lng: onboarded ? worker.lng : null,
    rateFrom: onboarded ? worker.rate_from : null,
    available: worker.available === 1,
    photoUrl: worker.photo_url,
    avatarColor: worker.avatar_color,
    portfolio: parsePortfolio(worker.portfolio),
    verificationStatus: worker.verification_status,
    verificationNote: worker.verification_note,
    onboardingComplete: onboarded,
    stats: {
      thisMonthJobs: monthPaid.length,
      thisMonthEarnings: earnings,
      totalJobs: computeJobsCompleted(db, worker),
      rating: rating.avg,
      ratingsCount: rating.count,
    },
  };
}

// Privacy rules baked into the booking view:
//  - the worker sees the customer's address and phone only after accepting the job;
//  - commission and worker payout are derived from the agreed price (10% to Hustla).
export function toBookingView(db: DatabaseSync, booking: BookingRow, user: UserRow): Booking {
  const worker = db.prepare("SELECT * FROM workers WHERE id = ?").get(booking.worker_id) as
    | WorkerRow
    | undefined;
  const viewerIsWorker = worker?.user_id === user.id;
  const viewerRole: Role = viewerIsWorker ? "WORKER" : "CUSTOMER";
  const bookingReviews = db
    .prepare("SELECT * FROM reviews WHERE booking_id = ?")
    .all(booking.id) as unknown as ReviewRow[];
  const customerReview = bookingReviews.find((r) => r.direction === "CUSTOMER_TO_WORKER") ?? null;
  const workerReview = bookingReviews.find((r) => r.direction === "WORKER_TO_CUSTOMER") ?? null;
  const price = booking.agreed_price;
  const accepted = booking.accepted_at !== null;
  const addressVisible = !viewerIsWorker || accepted;
  const phoneVisible = !viewerIsWorker || accepted;
  const rating = worker ? computeRating(db, worker.id) : { avg: null, count: 0 };

  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    viewerRole,
    customerName: booking.customer_name,
    customerPhone: phoneVisible ? booking.customer_phone : null,
    workerId: booking.worker_id,
    workerName: worker?.name ?? "Worker",
    workerTradeId: worker?.trade_id ?? "",
    workerTradeName: worker ? tradeName(worker.trade_id) : "",
    workerAvatarColor: worker?.avatar_color ?? "#ffd23f",
    workerPhotoUrl: worker?.photo_url ?? null,
    workerRating: rating.avg,
    counterpartyName: viewerIsWorker ? booking.customer_name : (worker?.name ?? "Worker"),
    description: booking.description,
    area: booking.area,
    address: addressVisible ? booking.address : null,
    scheduledDate: booking.scheduled_date,
    scheduledTime: booking.scheduled_time,
    customerBudget: booking.customer_budget,
    agreedPrice: price,
    commission: price != null ? commissionFor(price) : null,
    workerPayout: price != null ? price - commissionFor(price) : null,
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
    cancelReason: booking.cancel_reason,
    declineReason: booking.decline_reason,
    disputeReason: booking.dispute_reason,
    paymentReference: booking.payment_reference,
    myReview: viewerIsWorker ? workerReview && reviewToJson(workerReview) : customerReview && reviewToJson(customerReview),
    theirReview: viewerIsWorker
      ? customerReview && reviewToJson(customerReview)
      : workerReview && reviewToJson(workerReview),
  };
}
