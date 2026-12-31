import type { PaymentProviderName } from "../config.js";
import type { Db } from "../db/adapter.js";
import { findArea, haversineKm } from "../domain/areas.js";
import { commissionFor, payoutFor } from "../domain/money.js";
import { parseWorkerSubaccounts } from "../domain/subaccounts.js";
import { tradeName } from "../domain/trades.js";
import type {
  Booking,
  BookingRow,
  PayoutAccount,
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
    email: row.email,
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

export async function computeRating(db: Db, workerId: string): Promise<{ avg: number | null; count: number }> {
  const row = await db.get<{ count: number; avg: number | null }>(
    "SELECT COUNT(*) AS count, AVG(rating) AS avg FROM reviews WHERE worker_id = ? AND direction = 'CUSTOMER_TO_WORKER'",
    [workerId]
  );
  if (!row || row.count === 0 || row.avg === null) return { avg: null, count: 0 };
  return { avg: Math.round(row.avg * 10) / 10, count: row.count };
}

export async function countPaidBookings(db: Db, workerId: string): Promise<number> {
  const row = await db.get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM bookings WHERE worker_id = ? AND paid_at IS NOT NULL",
    [workerId]
  );
  return Number(row?.count ?? 0);
}

export async function computeJobsCompleted(db: Db, worker: WorkerRow): Promise<number> {
  return worker.jobs_completed_base + (await countPaidBookings(db, worker.id));
}

function cityOf(areaName: string): string {
  return findArea(areaName)?.city ?? "Nigeria";
}

function distanceTo(worker: WorkerRow, lat: number, lng: number): number {
  return Math.round(haversineKm(lat, lng, worker.lat, worker.lng) * 10) / 10;
}

export async function toSummary(
  db: Db,
  worker: WorkerRow,
  center?: { lat: number; lng: number }
): Promise<WorkerSummary> {
  const rating = await computeRating(db, worker.id);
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
    jobsCompleted: await computeJobsCompleted(db, worker),
    available: worker.available === 1,
    verified: worker.verification_status === "VERIFIED",
    photoUrl: worker.photo_url,
    avatarColor: worker.avatar_color,
  };
}

export async function toWorkerProfile(db: Db, worker: WorkerRow): Promise<WorkerProfile> {
  const summary = await toSummary(db, worker);
  const reviews = await db.all<ReviewRow>(
    "SELECT * FROM reviews WHERE worker_id = ? AND direction = 'CUSTOMER_TO_WORKER' ORDER BY created_at DESC",
    [worker.id]
  );
  return {
    ...summary,
    verificationStatus: worker.verification_status,
    portfolio: parsePortfolio(worker.portfolio),
    reviews: reviews.map(reviewToJson),
    memberSince: worker.member_since,
  };
}

// The payout account is only ever shown to the worker themself, and the account number is
// masked: the full number never leaves the server. Auto payout is ready when the worker has a
// subaccount with every enabled payment provider (the customer may pay through any of them).
export function payoutAccountOf(worker: WorkerRow, activeProviders: PaymentProviderName[]): PayoutAccount | null {
  if (!worker.bank_code || !worker.bank_name || !worker.account_number || !worker.account_name) return null;
  const masked = "•".repeat(Math.max(worker.account_number.length - 4, 0)) + worker.account_number.slice(-4);
  const subaccounts = parseWorkerSubaccounts(worker.subaccounts);
  return {
    bankCode: worker.bank_code,
    bankName: worker.bank_name,
    accountName: worker.account_name,
    accountNumberMasked: masked,
    ready: activeProviders.every((name) => Boolean(subaccounts[name]?.code)),
  };
}

export async function toWorkerMe(
  db: Db,
  worker: WorkerRow,
  activeProviders: PaymentProviderName[]
): Promise<WorkerMe> {
  const rating = await computeRating(db, worker.id);
  const paid = await db.all<{ agreed_price: number | null; paid_at: string }>(
    "SELECT agreed_price, paid_at FROM bookings WHERE worker_id = ? AND paid_at IS NOT NULL",
    [worker.id]
  );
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
    payout: payoutAccountOf(worker, activeProviders),
    stats: {
      thisMonthJobs: monthPaid.length,
      thisMonthEarnings: earnings,
      totalJobs: await computeJobsCompleted(db, worker),
      rating: rating.avg,
      ratingsCount: rating.count,
    },
  };
}

// Privacy rules baked into the booking view:
//  - the worker sees the customer's address and phone only after accepting the job;
//  - commission and worker payout are derived from the agreed price (10% to Hustla).
export async function toBookingView(db: Db, booking: BookingRow, user: UserRow): Promise<Booking> {
  const worker = await db.get<WorkerRow>("SELECT * FROM workers WHERE id = ?", [booking.worker_id]);
  const viewerIsWorker = worker?.user_id === user.id;
  const viewerRole: Role = viewerIsWorker ? "WORKER" : "CUSTOMER";
  const bookingReviews = await db.all<ReviewRow>("SELECT * FROM reviews WHERE booking_id = ?", [booking.id]);
  const customerReview = bookingReviews.find((r) => r.direction === "CUSTOMER_TO_WORKER") ?? null;
  const workerReview = bookingReviews.find((r) => r.direction === "WORKER_TO_CUSTOMER") ?? null;
  const price = booking.agreed_price;
  const accepted = booking.accepted_at !== null;
  const addressVisible = !viewerIsWorker || accepted;
  const phoneVisible = !viewerIsWorker || accepted;
  const rating = worker ? await computeRating(db, worker.id) : { avg: null, count: 0 };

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
    lat: addressVisible ? booking.lat : null,
    lng: addressVisible ? booking.lng : null,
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
