// Admin API shapes (kept in sync with backend/src/domain/types.ts).

export type Role = "CUSTOMER" | "WORKER";
export type VerificationStatus = "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";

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

export type IdType = "NIN" | "DRIVERS_LICENSE" | "PASSPORT" | "VOTERS_CARD";
export type DisputeOutcome = "CUSTOMER" | "WORKER" | "DISMISSED";
export type PaymentStatus = "pending" | "paid" | "failed" | "abandoned";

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
  paymentStatus: PaymentStatus | null;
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
  status: PaymentStatus;
  provider: string;
  createdAt: string;
  paidAt: string | null;
}

export interface AdminPaymentsResult {
  payments: AdminPayment[];
  totals: { collected: number; commission: number; payouts: number };
}
