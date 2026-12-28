import type { BookingStatus, DisputeOutcome, IdType, PaymentStatus, VerificationStatus } from "./types";

export type BadgeTone = "neutral" | "lime" | "sun" | "flame" | "volt" | "blush" | "danger" | "ink" | "sky" | "muted";

export const BOOKING_STATUSES: BookingStatus[] = [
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

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  REQUESTED: "Requested",
  ACCEPTED: "Accepted",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  PAID: "Paid",
  RATED: "Rated",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  DISPUTED: "Disputed",
};

export const BOOKING_STATUS_TONE: Record<BookingStatus, BadgeTone> = {
  REQUESTED: "sun",
  ACCEPTED: "sky",
  IN_PROGRESS: "volt",
  COMPLETED: "blush",
  PAID: "lime",
  RATED: "lime",
  DECLINED: "muted",
  CANCELLED: "muted",
  DISPUTED: "danger",
};

export const VERIFICATION_STATUS_LABEL: Record<VerificationStatus, string> = {
  UNVERIFIED: "Unverified",
  PENDING: "Pending",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
};

export const VERIFICATION_STATUS_TONE: Record<VerificationStatus, BadgeTone> = {
  UNVERIFIED: "muted",
  PENDING: "sun",
  VERIFIED: "lime",
  REJECTED: "danger",
};

export const ID_TYPE_LABEL: Record<IdType, string> = {
  NIN: "NIN slip",
  DRIVERS_LICENSE: "Driver's licence",
  PASSPORT: "International passport",
  VOTERS_CARD: "Voter's card",
};

export const DISPUTE_OUTCOME_LABEL: Record<DisputeOutcome, string> = {
  CUSTOMER: "Favoured customer",
  WORKER: "Favoured worker",
  DISMISSED: "Dismissed",
};

export const DISPUTE_OUTCOME_TONE: Record<DisputeOutcome, BadgeTone> = {
  CUSTOMER: "volt",
  WORKER: "lime",
  DISMISSED: "muted",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Pending",
  paid: "Paid",
  failed: "Failed",
  abandoned: "Abandoned",
};

export const PAYMENT_STATUS_TONE: Record<PaymentStatus, BadgeTone> = {
  pending: "sun",
  paid: "lime",
  failed: "danger",
  abandoned: "muted",
};
