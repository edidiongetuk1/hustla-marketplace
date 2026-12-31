// API response shapes. Kept in sync with the Hustla frontend contract.

export type Role = "CUSTOMER" | "WORKER";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  createdAt: string;
}

export type VerificationStatus = "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";

export interface PortfolioItem {
  id: string;
  url: string | null;
  label: string;
  color: string;
}

export type ReviewDirection = "CUSTOMER_TO_WORKER" | "WORKER_TO_CUSTOMER";

export interface Review {
  id: string;
  bookingId: string;
  workerId: string;
  authorId: string;
  authorName: string;
  rating: number;
  comment: string;
  direction: ReviewDirection;
  createdAt: string;
}

export interface WorkerSummary {
  id: string;
  name: string;
  tradeId: string;
  tradeName: string;
  bio: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  rateFrom: number;
  rating: number | null;
  ratingsCount: number;
  jobsCompleted: number;
  available: boolean;
  verified: boolean;
  photoUrl: string | null;
  avatarColor: string;
}

export interface WorkerProfile extends WorkerSummary {
  verificationStatus: VerificationStatus;
  portfolio: PortfolioItem[];
  reviews: Review[];
  memberSince: string;
}

export interface PayoutAccount {
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumberMasked: string;
  ready: boolean;
}

export interface BankOption {
  code: string;
  name: string;
}

export interface WorkerMe {
  tradeId: string | null;
  bio: string;
  area: string;
  lat: number | null;
  lng: number | null;
  rateFrom: number | null;
  available: boolean;
  photoUrl: string | null;
  avatarColor: string;
  portfolio: PortfolioItem[];
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  onboardingComplete: boolean;
  payout: PayoutAccount | null;
  stats: {
    thisMonthJobs: number;
    thisMonthEarnings: number;
    totalJobs: number;
    rating: number | null;
    ratingsCount: number;
  };
}

export interface MeResponse {
  user: User;
  workerProfile: WorkerMe | null;
}

export interface OtpRequestResult {
  sent: true;
  devCode?: string;
  expiresInSeconds: number;
}

export type OtpVerifyResult =
  | { status: "AUTHENTICATED"; token: string; user: User }
  | { status: "NEEDS_PROFILE"; signupToken: string };

export interface AuthSession {
  token: string;
  user: User;
}

export type SearchSort = "nearest" | "rating" | "available";

export interface SearchCenter {
  lat: number;
  lng: number;
  label: string;
}

export interface SearchResult {
  workers: WorkerSummary[];
  center: SearchCenter | null;
}

export type BookingStatus =
  | "REQUESTED"
  | "ACCEPTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "PAID"
  | "RATED"
  | "DECLINED"
  | "CANCELLED"
  | "DISPUTED";

export interface Booking {
  id: string;
  reference: string;
  status: BookingStatus;
  viewerRole: Role;

  customerName: string;
  customerPhone: string | null;

  workerId: string;
  workerName: string;
  workerTradeId: string;
  workerTradeName: string;
  workerAvatarColor: string;
  workerPhotoUrl: string | null;
  workerRating: number | null;

  counterpartyName: string;

  description: string;
  area: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  scheduledDate: string;
  scheduledTime: string;
  customerBudget: number | null;
  agreedPrice: number | null;
  commission: number | null;
  workerPayout: number | null;

  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  paidAt: string | null;
  ratedAt: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  disputedAt: string | null;

  cancelReason: string | null;
  declineReason: string | null;
  disputeReason: string | null;
  paymentReference: string | null;

  myReview: Review | null;
  theirReview: Review | null;
}

export interface CreatePaymentResult {
  authorizationUrl: string;
  reference: string;
  mock: boolean;
}

export interface WaitlistResult {
  ok: true;
  position: number;
}

export type IdType = "NIN" | "DRIVERS_LICENSE" | "PASSPORT" | "VOTERS_CARD";

export interface UploadResult {
  url: string;
}

export type DisputeOutcome = "CUSTOMER" | "WORKER" | "DISMISSED";

// --- Admin (back-office) shapes ---

export interface AdminStats {
  users: { total: number; customers: number; workers: number };
  workers: { total: number; unverified: number; pending: number; verified: number; rejected: number; suspended: number };
  bookings: { total: number; active: number; byStatus: Record<BookingStatus, number> };
  money: { collected: number; commission: number; payouts: number; paidCount: number; pendingCount: number };
  pendingVerifications: number;
  openDisputes: number;
}

export interface AdminVerification {
  id: number;
  workerId: string;
  workerName: string;
  workerPhone: string | null;
  tradeId: string;
  tradeName: string;
  area: string;
  idType: IdType;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  note: string | null;
  hasDocument: boolean;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminWorker {
  id: string;
  name: string;
  phone: string | null;
  tradeId: string;
  tradeName: string;
  area: string;
  rateFrom: number;
  available: boolean;
  suspended: boolean;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  onboardingComplete: boolean;
  memberSince: string;
  rating: number | null;
  ratingsCount: number;
  jobsCompleted: number;
}

export interface AdminBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  customerName: string;
  customerPhone: string;
  workerId: string;
  workerName: string;
  workerTradeName: string;
  description: string;
  area: string;
  address: string;
  scheduledDate: string;
  scheduledTime: string;
  customerBudget: number | null;
  agreedPrice: number | null;
  commission: number | null;
  workerPayout: number | null;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  paidAt: string | null;
  ratedAt: string | null;
  declinedAt: string | null;
  cancelledAt: string | null;
  disputedAt: string | null;
  disputeReason: string | null;
  statusBeforeDispute: BookingStatus | null;
  disputeOutcome: DisputeOutcome | null;
  disputeNote: string | null;
  resolvedAt: string | null;
  cancelReason: string | null;
  declineReason: string | null;
  paymentReference: string | null;
  paymentStatus: PaymentRow["status"] | null;
}

export interface AdminPayment {
  reference: string;
  bookingId: string;
  bookingReference: string;
  customerName: string;
  workerName: string;
  amount: number;
  commission: number;
  payout: number;
  status: PaymentRow["status"];
  provider: string;
  createdAt: string;
  paidAt: string | null;
}

export interface AdminPaymentsResult {
  payments: AdminPayment[];
  totals: { collected: number; commission: number; payouts: number };
}

// --- Database row shapes (snake_case, as stored in SQLite) ---

export interface UserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  created_at: string;
}

export interface WorkerRow {
  id: string;
  user_id: string | null;
  name: string;
  trade_id: string;
  bio: string;
  area: string;
  lat: number;
  lng: number;
  rate_from: number;
  available: number;
  photo_url: string | null;
  avatar_color: string;
  portfolio: string;
  member_since: string;
  verification_status: VerificationStatus;
  verification_note: string | null;
  onboarding_complete: number;
  jobs_completed_base: number;
  suspended: number;
  // Payout bank account + provider subaccount for automatic split payments (NULL until set up).
  // subaccount_ref is the provider's extra update handle (Flutterwave's numeric id).
  bank_code: string | null;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  subaccount_code: string | null;
  subaccount_ref: string | null;
}

export interface BookingRow {
  id: string;
  reference: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  worker_id: string;
  description: string;
  area: string;
  address: string;
  lat: number | null;
  lng: number | null;
  scheduled_date: string;
  scheduled_time: string;
  customer_budget: number | null;
  agreed_price: number | null;
  status: BookingStatus;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  paid_at: string | null;
  rated_at: string | null;
  declined_at: string | null;
  cancelled_at: string | null;
  disputed_at: string | null;
  cancel_reason: string | null;
  decline_reason: string | null;
  dispute_reason: string | null;
  payment_reference: string | null;
  status_before_dispute: BookingStatus | null;
  dispute_outcome: DisputeOutcome | null;
  dispute_note: string | null;
  resolved_at: string | null;
}

export interface ReviewRow {
  id: string;
  booking_id: string | null;
  worker_id: string;
  author_id: string;
  author_name: string;
  rating: number;
  comment: string;
  direction: ReviewDirection;
  created_at: string;
}

export interface PaymentRow {
  reference: string;
  booking_id: string;
  amount: number;
  commission: number;
  payout: number;
  status: "pending" | "paid" | "failed" | "abandoned";
  provider: string;
  created_at: string;
  paid_at: string | null;
}

export interface VerificationRow {
  id: number;
  worker_id: string;
  id_type: IdType;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  note: string | null;
  document_ref: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface EmailOtpRow {
  email: string;
  code_hash: string;
  expires_at: number;
  attempts: number;
  last_sent_at: number;
}
