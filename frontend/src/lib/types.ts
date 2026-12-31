export type Role = "CUSTOMER" | "WORKER";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  createdAt: string;
}

export interface Trade {
  id: string;
  name: string;
  plural: string;
  icon: string;
  color: string;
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

export interface PayoutPayload {
  bankCode: string;
  accountNumber: string;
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

export interface SignupPayload {
  signupToken: string;
  name: string;
  phone: string;
  role: Role;
}

export interface AuthSession {
  token: string;
  user: User;
}

export type SearchSort = "nearest" | "rating" | "available";

export interface SearchQuery {
  tradeId: string;
  area?: string;
  lat?: number;
  lng?: number;
  sort?: SearchSort;
}

export interface SearchResult {
  workers: WorkerSummary[];
  center: { lat: number; lng: number; label: string } | null;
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

export interface CreateBookingPayload {
  workerId: string;
  description: string;
  address: string;
  area: string;
  lat?: number | null;
  lng?: number | null;
  scheduledDate: string;
  scheduledTime: string;
  budget: number | null;
}

export interface AcceptBookingPayload {
  price: number;
}

export interface PaymentProviderOption {
  id: string;
  label: string;
}

export interface CreatePaymentResult {
  authorizationUrl: string;
  reference: string;
  mock: boolean;
}

export interface WaitlistPayload {
  name: string;
  phone: string;
  role: Role;
  area?: string;
  tradeId?: string;
}

export interface WaitlistResult {
  ok: true;
  position: number;
}

export interface OnboardingPayload {
  tradeId: string;
  bio: string;
  area: string;
  lat: number;
  lng: number;
  rateFrom: number;
  photoUrl: string | null;
  portfolio: PortfolioItem[];
}

export type IdType = "NIN" | "DRIVERS_LICENSE" | "PASSPORT" | "VOTERS_CARD";

export interface VerificationPayload {
  idType: IdType;
  idNumber: string;
  documentUrl: string | null;
}

export interface RatePayload {
  rating: number;
  comment: string;
}

export interface UploadResult {
  url: string;
}

export type UploadPurpose = "portfolio" | "id";

export interface HustlaApi {
  waitlist: {
    join(payload: WaitlistPayload): Promise<WaitlistResult>;
  };
  auth: {
    requestOtp(email: string): Promise<OtpRequestResult>;
    verifyOtp(email: string, code: string): Promise<OtpVerifyResult>;
    completeSignup(payload: SignupPayload): Promise<AuthSession>;
    me(): Promise<MeResponse>;
    updateMe(patch: { name?: string }): Promise<User>;
  };
  workers: {
    search(query: SearchQuery): Promise<SearchResult>;
    get(id: string): Promise<WorkerProfile>;
    me(): Promise<WorkerMe>;
    completeOnboarding(payload: OnboardingPayload): Promise<WorkerMe>;
    setAvailability(available: boolean): Promise<WorkerMe>;
    submitVerification(payload: VerificationPayload): Promise<WorkerMe>;
    demoApprove(): Promise<WorkerMe>;
    banks(): Promise<BankOption[]>;
    savePayout(payload: PayoutPayload): Promise<WorkerMe>;
  };
  bookings: {
    create(payload: CreateBookingPayload): Promise<Booking>;
    list(): Promise<Booking[]>;
    get(id: string): Promise<Booking>;
    accept(id: string, payload: AcceptBookingPayload): Promise<Booking>;
    decline(id: string, reason?: string): Promise<Booking>;
    start(id: string): Promise<Booking>;
    complete(id: string): Promise<Booking>;
    cancel(id: string, reason?: string): Promise<Booking>;
    dispute(id: string, reason: string): Promise<Booking>;
    rate(id: string, payload: RatePayload): Promise<Booking>;
  };
  payments: {
    providers(): Promise<PaymentProviderOption[]>;
    initiate(bookingId: string, provider?: string): Promise<CreatePaymentResult>;
    verify(reference: string): Promise<Booking>;
  };
  uploads: {
    image(file: File, purpose?: UploadPurpose): Promise<UploadResult>;
  };
}
