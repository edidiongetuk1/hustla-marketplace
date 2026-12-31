import { findArea, nearestArea } from "@/lib/areas";
import { ApiError } from "@/lib/api/error";
import { getAuthToken } from "@/lib/api/http";
import { isValidEmail, isValidNgPhone, normalizeEmail, normalizePhone, todayIso } from "@/lib/format";
import { getTrade } from "@/lib/trades";
import type {
  AcceptBookingPayload,
  AuthSession,
  BankOption,
  Booking,
  BookingStatus,
  CreateBookingPayload,
  CreatePaymentResult,
  HustlaApi,
  IdType,
  MeResponse,
  OnboardingPayload,
  OtpRequestResult,
  OtpVerifyResult,
  PayoutAccount,
  PayoutPayload,
  PaymentProviderOption,
  PortfolioItem,
  RatePayload,
  Review,
  SearchQuery,
  SearchResult,
  SignupPayload,
  UploadResult,
  User,
  VerificationPayload,
  WaitlistPayload,
  WaitlistResult,
  WorkerMe,
  WorkerProfile,
  WorkerSummary,
} from "@/lib/types";
import {
  computeJobsCompleted,
  computeRating,
  distanceTo,
  getDb,
  persist,
  pickAvatarColor,
  pickTileColor,
  tradeName,
  type MockBooking,
  type MockDB,
  type MockWorker,
} from "./db";

const OTP_CODE = "123456";
const COMMISSION_RATE = 0.1;
const ID_TYPES: IdType[] = ["NIN", "DRIVERS_LICENSE", "PASSPORT", "VOTERS_CARD"];

// Simulated settlement banks for mock mode (mirrors the backend mock provider list).
const NIGERIAN_BANKS: BankOption[] = [
  { code: "044", name: "Access Bank" },
  { code: "050", name: "Ecobank" },
  { code: "214", name: "FCMB" },
  { code: "070", name: "Fidelity Bank" },
  { code: "011", name: "First Bank" },
  { code: "058", name: "GTBank" },
  { code: "082", name: "Keystone Bank" },
  { code: "50211", name: "Kuda MFB" },
  { code: "50515", name: "Moniepoint MFB" },
  { code: "999992", name: "OPay" },
  { code: "999991", name: "PalmPay" },
  { code: "076", name: "Polaris Bank" },
  { code: "221", name: "Stanbic IBTC" },
  { code: "232", name: "Sterling Bank" },
  { code: "033", name: "UBA" },
  { code: "032", name: "Union Bank" },
  { code: "215", name: "Unity Bank" },
  { code: "035", name: "Wema Bank" },
  { code: "057", name: "Zenith Bank" },
];

function delay(ms = 160): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms + Math.floor(Math.random() * 140)));
}

function nowIso(): string {
  return new Date().toISOString();
}

function fail(message: string, code = "VALIDATION", status = 400): never {
  throw new ApiError(message, code, status);
}

function currentUser(db: MockDB): User {
  const token = getAuthToken();
  if (!token || !token.startsWith("mock_")) {
    fail("Please log in to continue.", "UNAUTHORIZED", 401);
  }
  const user = db.users.find((u) => `mock_${u.id}` === token);
  if (!user) fail("Your session has expired. Please log in again.", "UNAUTHORIZED", 401);
  return user;
}

function workerOf(db: MockDB, user: User): MockWorker | null {
  return db.workers.find((w) => w.userId === user.id) ?? null;
}

function requireWorker(db: MockDB): { user: User; worker: MockWorker } {
  const user = currentUser(db);
  const worker = workerOf(db, user);
  if (user.role !== "WORKER" || !worker) {
    fail("This area is only available to worker accounts.", "FORBIDDEN", 403);
  }
  return { user, worker };
}

function cityOf(areaName: string): string {
  return findArea(areaName)?.city ?? "Nigeria";
}

function toSummary(db: MockDB, worker: MockWorker, center?: { lat: number; lng: number }): WorkerSummary {
  const rating = computeRating(db, worker.id);
  return {
    id: worker.id,
    name: worker.name,
    tradeId: worker.tradeId,
    tradeName: tradeName(worker.tradeId),
    bio: worker.bio,
    area: worker.area,
    city: cityOf(worker.area),
    lat: worker.lat,
    lng: worker.lng,
    distanceKm: center ? distanceTo(db, worker, center.lat, center.lng) : null,
    rateFrom: worker.rateFrom,
    rating: rating.avg,
    ratingsCount: rating.count,
    jobsCompleted: computeJobsCompleted(db, worker),
    available: worker.available,
    verified: worker.verificationStatus === "VERIFIED",
    photoUrl: worker.photoUrl,
    avatarColor: worker.avatarColor,
  };
}

function toWorkerMe(db: MockDB, worker: MockWorker): WorkerMe {
  const rating = computeRating(db, worker.id);
  const paid = db.bookings.filter((b) => b.workerId === worker.id && b.paidAt !== null);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const monthPaid = paid.filter((b) => new Date(b.paidAt as string).getTime() >= monthStart);
  const earnings = monthPaid.reduce((sum, b) => {
    const price = b.agreedPrice ?? 0;
    return sum + Math.round(price * (1 - COMMISSION_RATE));
  }, 0);
  return {
    tradeId: worker.onboardingComplete ? worker.tradeId : null,
    bio: worker.bio,
    area: worker.area,
    lat: worker.onboardingComplete ? worker.lat : null,
    lng: worker.onboardingComplete ? worker.lng : null,
    rateFrom: worker.onboardingComplete ? worker.rateFrom : null,
    available: worker.available,
    photoUrl: worker.photoUrl,
    avatarColor: worker.avatarColor,
    portfolio: worker.portfolio,
    verificationStatus: worker.verificationStatus,
    verificationNote: worker.verificationNote,
    onboardingComplete: worker.onboardingComplete,
    payout: worker.payout ?? null,
    stats: {
      thisMonthJobs: monthPaid.length,
      thisMonthEarnings: earnings,
      totalJobs: computeJobsCompleted(db, worker),
      rating: rating.avg,
      ratingsCount: rating.count,
    },
  };
}

function toBookingView(db: MockDB, booking: MockBooking, user: User): Booking {
  const worker = db.workers.find((w) => w.id === booking.workerId);
  const viewerIsWorker = worker?.userId === user.id;
  const viewerRole = viewerIsWorker ? "WORKER" : "CUSTOMER";
  const bookingReviews = db.reviews.filter((r) => r.bookingId === booking.id);
  const customerReview = bookingReviews.find((r) => r.direction === "CUSTOMER_TO_WORKER") ?? null;
  const workerReview = bookingReviews.find((r) => r.direction === "WORKER_TO_CUSTOMER") ?? null;
  const price = booking.agreedPrice;
  const accepted = booking.acceptedAt !== null;
  const addressVisible = !viewerIsWorker || accepted;
  const phoneVisible = !viewerIsWorker || accepted;
  const rating = worker ? computeRating(db, worker.id) : { avg: null, count: 0 };

  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    viewerRole,
    customerName: booking.customerName,
    customerPhone: phoneVisible ? booking.customerPhone : null,
    workerId: booking.workerId,
    workerName: worker?.name ?? "Worker",
    workerTradeId: worker?.tradeId ?? "",
    workerTradeName: worker ? tradeName(worker.tradeId) : "",
    workerAvatarColor: worker?.avatarColor ?? "#ffd23f",
    workerPhotoUrl: worker?.photoUrl ?? null,
    workerRating: rating.avg,
    counterpartyName: viewerIsWorker ? booking.customerName : worker?.name ?? "Worker",
    description: booking.description,
    area: booking.area,
    address: addressVisible ? booking.address : null,
    lat: addressVisible ? (booking.lat ?? null) : null,
    lng: addressVisible ? (booking.lng ?? null) : null,
    scheduledDate: booking.scheduledDate,
    scheduledTime: booking.scheduledTime,
    customerBudget: booking.customerBudget,
    agreedPrice: price,
    commission: price != null ? Math.round(price * COMMISSION_RATE) : null,
    workerPayout: price != null ? price - Math.round(price * COMMISSION_RATE) : null,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    acceptedAt: booking.acceptedAt,
    startedAt: booking.startedAt,
    completedAt: booking.completedAt,
    paidAt: booking.paidAt,
    ratedAt: booking.ratedAt,
    declinedAt: booking.declinedAt,
    cancelledAt: booking.cancelledAt,
    disputedAt: booking.disputedAt,
    cancelReason: booking.cancelReason,
    declineReason: booking.declineReason,
    disputeReason: booking.disputeReason,
    paymentReference: booking.paymentReference,
    myReview: viewerIsWorker ? workerReview : customerReview,
    theirReview: viewerIsWorker ? customerReview : workerReview,
  };
}

function participantBooking(db: MockDB, user: User, id: string): { booking: MockBooking; worker: MockWorker } {
  const booking = db.bookings.find((b) => b.id === id);
  if (!booking) fail("We couldn't find that booking.", "NOT_FOUND", 404);
  const worker = db.workers.find((w) => w.id === booking.workerId);
  if (!worker) fail("We couldn't find that booking.", "NOT_FOUND", 404);
  const isCustomer = booking.customerId === user.id;
  const isWorker = worker.userId === user.id;
  if (!isCustomer && !isWorker) fail("You don't have access to this booking.", "FORBIDDEN", 403);
  return { booking, worker };
}

function touch(booking: MockBooking): void {
  booking.updatedAt = nowIso();
}

function normalizePortfolio(items: unknown, worker: MockWorker): PortfolioItem[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 8).map((raw, i) => {
    const item = raw as Partial<PortfolioItem>;
    const label = typeof item.label === "string" && item.label.trim() ? item.label.trim().slice(0, 60) : "Past work";
    return {
      id: typeof item.id === "string" && item.id ? item.id : `${worker.id}_p_${Date.now()}_${i}`,
      url: typeof item.url === "string" && item.url ? item.url : null,
      label,
      color: typeof item.color === "string" && item.color ? item.color : pickTileColor(i),
    };
  });
}

export const mockApi: HustlaApi = {
  waitlist: {
    async join(payload: WaitlistPayload): Promise<WaitlistResult> {
      await delay(450);
      const db = getDb();
      const name = payload.name?.trim() ?? "";
      if (name.length < 2) fail("Please tell us your name.");
      if (!isValidNgPhone(payload.phone ?? "")) {
        fail("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
      }
      const phone = normalizePhone(payload.phone);
      const existingIndex = db.waitlist.findIndex((entry) => entry.phone === phone);
      if (existingIndex >= 0) {
        return { ok: true, position: existingIndex + 1 };
      }
      db.waitlist.push({
        name,
        phone,
        role: payload.role,
        area: payload.area?.trim() || undefined,
        tradeId: payload.tradeId,
        createdAt: nowIso(),
      });
      persist();
      return { ok: true, position: db.waitlist.length };
    },
  },

  auth: {
    async requestOtp(email: string): Promise<OtpRequestResult> {
      await delay(500);
      if (!isValidEmail(email)) {
        fail("Enter a valid email address, e.g. name@example.com.");
      }
      return { sent: true, devCode: OTP_CODE, expiresInSeconds: 300 };
    },

    async verifyOtp(email: string, code: string): Promise<OtpVerifyResult> {
      await delay(500);
      if (!isValidEmail(email)) {
        fail("Enter a valid email address, e.g. name@example.com.");
      }
      if (code.trim() !== OTP_CODE) {
        fail("That code is incorrect. Check your email and try again.", "INVALID_OTP");
      }
      const db = getDb();
      const normalized = normalizeEmail(email);
      const user = db.users.find((u) => u.email === normalized);
      if (user) {
        return { status: "AUTHENTICATED", token: `mock_${user.id}`, user };
      }
      return { status: "NEEDS_PROFILE", signupToken: `signup:${normalized}` };
    },

    async completeSignup(payload: SignupPayload): Promise<AuthSession> {
      await delay(400);
      const db = getDb();
      if (!payload.signupToken.startsWith("signup:")) {
        fail("Your sign-up session expired. Request a new code.", "SIGNUP_EXPIRED", 400);
      }
      const email = payload.signupToken.slice("signup:".length);
      const name = payload.name?.trim() ?? "";
      if (name.length < 2) fail("Please enter your full name.");
      if (payload.role !== "CUSTOMER" && payload.role !== "WORKER") {
        fail("Choose whether you want to hire or find work.");
      }
      if (!isValidNgPhone(payload.phone ?? "")) {
        fail("Enter a valid Nigerian phone number, e.g. 0803 123 4567.");
      }
      const phone = normalizePhone(payload.phone);
      const existing = db.users.find((u) => u.email === email);
      if (existing) {
        return { token: `mock_${existing.id}`, user: existing };
      }
      if (db.users.some((u) => u.phone === phone)) {
        fail(
          "That phone number is already linked to another account. Use a different number or log in with your email.",
          "PHONE_IN_USE",
          409
        );
      }
      const seq = db.seq++;
      const user: User = {
        id: `u_${seq}`,
        name,
        email,
        phone,
        role: payload.role,
        createdAt: nowIso(),
      };
      db.users.push(user);
      if (payload.role === "WORKER") {
        db.workers.push({
          id: `wk_${seq}`,
          userId: user.id,
          name,
          tradeId: "plumber",
          bio: "",
          area: "",
          lat: 0,
          lng: 0,
          rateFrom: 0,
          available: true,
          photoUrl: null,
          avatarColor: pickAvatarColor(seq),
          portfolio: [],
          memberSince: nowIso(),
          verificationStatus: "UNVERIFIED",
          verificationNote: null,
          onboardingComplete: false,
          jobsCompletedBase: 0,
        });
      }
      persist();
      return { token: `mock_${user.id}`, user };
    },

    async me(): Promise<MeResponse> {
      await delay(120);
      const db = getDb();
      const user = currentUser(db);
      const worker = workerOf(db, user);
      return { user, workerProfile: worker ? toWorkerMe(db, worker) : null };
    },

    async updateMe(patch: { name?: string }): Promise<User> {
      await delay(300);
      const db = getDb();
      const user = currentUser(db);
      if (patch.name !== undefined) {
        const name = patch.name.trim();
        if (name.length < 2) fail("Please enter your full name.");
        user.name = name;
        const worker = workerOf(db, user);
        if (worker) worker.name = name;
      }
      persist();
      return user;
    },
  },

  workers: {
    async search(query: SearchQuery): Promise<SearchResult> {
      await delay(380);
      const db = getDb();
      if (!getTrade(query.tradeId)) fail("Choose a trade to search for.");
      let center: { lat: number; lng: number; label: string } | null = null;
      const hasCoords =
        typeof query.lat === "number" &&
        typeof query.lng === "number" &&
        Number.isFinite(query.lat) &&
        Number.isFinite(query.lng) &&
        (query.lat !== 0 || query.lng !== 0);
      if (hasCoords) {
        center = {
          lat: query.lat as number,
          lng: query.lng as number,
          label: query.area?.trim() || nearestArea(query.lat as number, query.lng as number).name,
        };
      } else if (query.area?.trim()) {
        const area = findArea(query.area);
        if (!area) {
          fail(
            "We couldn't find that area. Try a nearby area name or use your location.",
            "AREA_NOT_FOUND",
            404
          );
        }
        center = { lat: area.lat, lng: area.lng, label: area.name };
      } else {
        fail("Enter your area or use your location.");
      }

      const sort = query.sort ?? "nearest";
      const list = db.workers
        .filter(
          (w) =>
            w.verificationStatus === "VERIFIED" &&
            w.onboardingComplete &&
            w.tradeId === query.tradeId
        )
        .map((w) => toSummary(db, w, center as { lat: number; lng: number }));

      list.sort((a, b) => {
        const da = a.distanceKm ?? Infinity;
        const db_ = b.distanceKm ?? Infinity;
        if (sort === "rating") {
          const ra = a.rating ?? -1;
          const rb = b.rating ?? -1;
          if (rb !== ra) return rb - ra;
          return da - db_;
        }
        if (sort === "available") {
          if (a.available !== b.available) return a.available ? -1 : 1;
          return da - db_;
        }
        return da - db_;
      });

      return { workers: list, center };
    },

    async get(id: string): Promise<WorkerProfile> {
      await delay(320);
      const db = getDb();
      const worker = db.workers.find((w) => w.id === id);
      if (!worker || worker.verificationStatus !== "VERIFIED" || !worker.onboardingComplete) {
        fail("We couldn't find that worker.", "NOT_FOUND", 404);
      }
      const summary = toSummary(db, worker);
      const reviews = db.reviews
        .filter((r) => r.workerId === worker.id && r.direction === "CUSTOMER_TO_WORKER")
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return {
        ...summary,
        verificationStatus: worker.verificationStatus,
        portfolio: worker.portfolio,
        reviews,
        memberSince: worker.memberSince,
      };
    },

    async me(): Promise<WorkerMe> {
      await delay(140);
      const db = getDb();
      const { worker } = requireWorker(db);
      return toWorkerMe(db, worker);
    },

    async completeOnboarding(payload: OnboardingPayload): Promise<WorkerMe> {
      await delay(500);
      const db = getDb();
      const { worker } = requireWorker(db);
      if (!getTrade(payload.tradeId)) fail("Choose your trade.");
      const bio = payload.bio?.trim() ?? "";
      if (bio.length < 10) fail("Write a short description of your work (at least 10 characters).");
      if (bio.length > 600) fail("Keep your description under 600 characters.");
      const area = payload.area?.trim() ?? "";
      if (!area) fail("Tell customers which area you cover.");
      if (!Number.isFinite(payload.lat) || !Number.isFinite(payload.lng)) {
        fail("We couldn't locate that area. Pick an area from the list.");
      }
      const rate = Number(payload.rateFrom);
      if (!Number.isFinite(rate) || rate < 500) fail("Enter a starting rate of at least ₦500.");

      worker.tradeId = payload.tradeId;
      worker.bio = bio;
      worker.area = area;
      worker.lat = payload.lat;
      worker.lng = payload.lng;
      worker.rateFrom = Math.round(rate);
      worker.photoUrl = payload.photoUrl ?? null;
      worker.portfolio = normalizePortfolio(payload.portfolio, worker);
      worker.onboardingComplete = true;
      if (worker.verificationStatus === "UNVERIFIED") worker.verificationStatus = "UNVERIFIED";
      persist();
      return toWorkerMe(db, worker);
    },

    async setAvailability(available: boolean): Promise<WorkerMe> {
      await delay(220);
      const db = getDb();
      const { worker } = requireWorker(db);
      worker.available = Boolean(available);
      persist();
      return toWorkerMe(db, worker);
    },

    async submitVerification(payload: VerificationPayload): Promise<WorkerMe> {
      await delay(600);
      const db = getDb();
      const { worker } = requireWorker(db);
      if (!worker.onboardingComplete) {
        fail("Finish your profile before submitting your ID.");
      }
      if (!ID_TYPES.includes(payload.idType)) fail("Choose a valid ID type.");
      const idNumber = (payload.idNumber ?? "").replace(/\s+/g, "");
      if (!/^[A-Za-z0-9]{6,20}$/.test(idNumber)) {
        fail("Enter a valid ID number (6–20 letters or digits).");
      }
      if (!payload.documentUrl) fail("Upload a photo of your ID document.");
      // Privacy: we only keep the verification result, never the raw ID number.
      worker.verificationStatus = "PENDING";
      worker.verificationNote = null;
      persist();
      return toWorkerMe(db, worker);
    },

    async demoApprove(): Promise<WorkerMe> {
      await delay(500);
      const db = getDb();
      const { worker } = requireWorker(db);
      worker.verificationStatus = "VERIFIED";
      worker.verificationNote = null;
      persist();
      return toWorkerMe(db, worker);
    },

    async banks(): Promise<BankOption[]> {
      await delay(140);
      return NIGERIAN_BANKS;
    },

    async savePayout(payload: PayoutPayload): Promise<WorkerMe> {
      await delay(520);
      const db = getDb();
      const { user, worker } = requireWorker(db);
      const bank = NIGERIAN_BANKS.find((b) => b.code === payload.bankCode);
      if (!bank) fail("Choose a bank from the list.");
      const accountNumber = (payload.accountNumber ?? "").replace(/[\s-]+/g, "");
      if (!/^\d{10}$/.test(accountNumber)) fail("Enter your 10-digit bank account number.");
      if (accountNumber === "0000000000") {
        fail(
          "We couldn't verify that account number. Check the bank and account number and try again.",
          "PAYOUT_ACCOUNT_INVALID",
          422
        );
      }
      const payout: PayoutAccount = {
        bankCode: bank.code,
        bankName: bank.name,
        accountName: (worker.name || user.name).toUpperCase(),
        accountNumberMasked: "•".repeat(Math.max(accountNumber.length - 4, 0)) + accountNumber.slice(-4),
        ready: true,
      };
      worker.payout = payout;
      persist();
      return toWorkerMe(db, worker);
    },
  },

  bookings: {
    async create(payload: CreateBookingPayload): Promise<Booking> {
      await delay(520);
      const db = getDb();
      const user = currentUser(db);
      if (user.role !== "CUSTOMER") {
        fail("Only customer accounts can send booking requests.", "FORBIDDEN", 403);
      }
      const worker = db.workers.find((w) => w.id === payload.workerId);
      if (!worker || worker.verificationStatus !== "VERIFIED") {
        fail("This worker is no longer available.", "NOT_FOUND", 404);
      }
      const description = payload.description?.trim() ?? "";
      if (description.length < 10) fail("Describe the job in at least 10 characters.");
      if (description.length > 800) fail("Keep the job description under 800 characters.");
      const address = payload.address?.trim() ?? "";
      if (address.length < 5) fail("Enter the full address where the work is needed.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.scheduledDate ?? "")) {
        fail("Choose a date for the visit.");
      }
      if (payload.scheduledDate < todayIso()) fail("Choose today or a later date.");
      const scheduledTime = payload.scheduledTime?.trim() ?? "";
      if (!/^\d{2}:\d{2}$/.test(scheduledTime)) fail("Choose a time for the visit.");
      let budget: number | null = null;
      if (payload.budget !== null && payload.budget !== undefined) {
        budget = Number(payload.budget);
        if (!Number.isFinite(budget) || budget < 500) {
          fail("Enter a budget of at least ₦500, or leave it blank.");
        }
        budget = Math.round(budget);
      }

      const seq = db.seq++;
      const now = nowIso();
      const area = payload.area?.trim() || worker.area;
      let lat: number | null = null;
      let lng: number | null = null;
      const hasLat = payload.lat !== null && payload.lat !== undefined;
      const hasLng = payload.lng !== null && payload.lng !== undefined;
      if (hasLat || hasLng) {
        lat = Number(payload.lat);
        lng = Number(payload.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          fail("The location pin is invalid. Drag the pin again or leave it off.");
        }
        lat = Math.round(lat * 1e6) / 1e6;
        lng = Math.round(lng * 1e6) / 1e6;
      }
      const booking: MockBooking = {
        id: `b_${seq}`,
        reference: `HST-${seq}`,
        customerId: user.id,
        customerName: user.name,
        customerPhone: user.phone,
        workerId: worker.id,
        description,
        area,
        address,
        lat,
        lng,
        scheduledDate: payload.scheduledDate,
        scheduledTime,
        customerBudget: budget,
        agreedPrice: null,
        status: "REQUESTED",
        createdAt: now,
        updatedAt: now,
        acceptedAt: null,
        startedAt: null,
        completedAt: null,
        paidAt: null,
        ratedAt: null,
        declinedAt: null,
        cancelledAt: null,
        disputedAt: null,
        cancelReason: null,
        declineReason: null,
        disputeReason: null,
        paymentReference: null,
      };
      db.bookings.push(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async list(): Promise<Booking[]> {
      await delay(300);
      const db = getDb();
      const user = currentUser(db);
      const worker = workerOf(db, user);
      const mine =
        user.role === "WORKER" && worker
          ? db.bookings.filter((b) => b.workerId === worker.id)
          : db.bookings.filter((b) => b.customerId === user.id);
      return mine
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((b) => toBookingView(db, b, user));
    },

    async get(id: string): Promise<Booking> {
      await delay(260);
      const db = getDb();
      const user = currentUser(db);
      const { booking } = participantBooking(db, user, id);
      return toBookingView(db, booking, user);
    },

    async accept(id: string, payload: AcceptBookingPayload): Promise<Booking> {
      await delay(420);
      const db = getDb();
      const user = currentUser(db);
      const { booking, worker } = participantBooking(db, user, id);
      if (worker.userId !== user.id) fail("Only the worker can respond to this request.", "FORBIDDEN", 403);
      if (booking.status !== "REQUESTED") fail("This request has already been handled.", "INVALID_STATE", 409);
      const price = Number(payload.price);
      if (!Number.isFinite(price) || price < 500) fail("Enter a final price of at least ₦500.");
      booking.agreedPrice = Math.round(price);
      booking.status = "ACCEPTED";
      booking.acceptedAt = nowIso();
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async decline(id: string, reason?: string): Promise<Booking> {
      await delay(380);
      const db = getDb();
      const user = currentUser(db);
      const { booking, worker } = participantBooking(db, user, id);
      if (worker.userId !== user.id) fail("Only the worker can decline this request.", "FORBIDDEN", 403);
      if (booking.status !== "REQUESTED") fail("This request has already been handled.", "INVALID_STATE", 409);
      booking.status = "DECLINED";
      booking.declinedAt = nowIso();
      booking.declineReason = reason?.trim() || null;
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async start(id: string): Promise<Booking> {
      await delay(380);
      const db = getDb();
      const user = currentUser(db);
      const { booking, worker } = participantBooking(db, user, id);
      if (worker.userId !== user.id) fail("Only the worker can start the job.", "FORBIDDEN", 403);
      if (booking.status !== "ACCEPTED") fail("Accept the request before starting the job.", "INVALID_STATE", 409);
      booking.status = "IN_PROGRESS";
      booking.startedAt = nowIso();
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async complete(id: string): Promise<Booking> {
      await delay(380);
      const db = getDb();
      const user = currentUser(db);
      const { booking, worker } = participantBooking(db, user, id);
      if (worker.userId !== user.id) fail("Only the worker can mark the job complete.", "FORBIDDEN", 403);
      if (booking.status !== "IN_PROGRESS") fail("Start the job before marking it complete.", "INVALID_STATE", 409);
      booking.status = "COMPLETED";
      booking.completedAt = nowIso();
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async cancel(id: string, reason?: string): Promise<Booking> {
      await delay(380);
      const db = getDb();
      const user = currentUser(db);
      const { booking } = participantBooking(db, user, id);
      if (booking.customerId !== user.id) fail("Only the customer can cancel this booking.", "FORBIDDEN", 403);
      if (booking.status !== "REQUESTED" && booking.status !== "ACCEPTED") {
        fail("This booking can no longer be cancelled here. Report a problem instead.", "INVALID_STATE", 409);
      }
      booking.status = "CANCELLED";
      booking.cancelledAt = nowIso();
      booking.cancelReason = reason?.trim() || null;
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async dispute(id: string, reason: string): Promise<Booking> {
      await delay(420);
      const db = getDb();
      const user = currentUser(db);
      const { booking } = participantBooking(db, user, id);
      const text = reason?.trim() ?? "";
      if (text.length < 5) fail("Tell us what went wrong (at least 5 characters).");
      const allowed: BookingStatus[] = ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "PAID", "RATED"];
      if (!allowed.includes(booking.status)) {
        fail("This booking can't be reported right now.", "INVALID_STATE", 409);
      }
      booking.status = "DISPUTED";
      booking.disputedAt = nowIso();
      booking.disputeReason = text.slice(0, 1000);
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },

    async rate(id: string, payload: RatePayload): Promise<Booking> {
      await delay(420);
      const db = getDb();
      const user = currentUser(db);
      const { booking, worker } = participantBooking(db, user, id);
      const rating = Number(payload.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        fail("Choose a rating from 1 to 5 stars.");
      }
      const comment = payload.comment?.trim() ?? "";
      if (comment.length > 500) fail("Keep your review under 500 characters.");
      if (!booking.paidAt || (booking.status !== "PAID" && booking.status !== "RATED")) {
        fail("You can rate after the job has been paid for.", "INVALID_STATE", 409);
      }
      const viewerIsWorker = worker.userId === user.id;
      const direction = viewerIsWorker ? "WORKER_TO_CUSTOMER" : "CUSTOMER_TO_WORKER";
      const existing = db.reviews.find((r) => r.bookingId === booking.id && r.direction === direction);
      if (existing) fail("You have already rated this job.", "ALREADY_RATED", 409);

      const review: Review = {
        id: `rev_${db.seq++}`,
        bookingId: booking.id,
        workerId: booking.workerId,
        authorId: viewerIsWorker ? worker.id : user.id,
        authorName: viewerIsWorker ? worker.name : user.name,
        rating,
        comment,
        direction,
        createdAt: nowIso(),
      };
      db.reviews.push(review);
      if (!viewerIsWorker && booking.status === "PAID") {
        booking.status = "RATED";
        booking.ratedAt = nowIso();
      }
      touch(booking);
      persist();
      return toBookingView(db, booking, user);
    },
  },

  payments: {
    async providers(): Promise<PaymentProviderOption[]> {
      await delay(150);
      return [{ id: "mock", label: "Test mode" }];
    },

    async initiate(bookingId: string, provider?: string): Promise<CreatePaymentResult> {
      await delay(450);
      if (provider && provider !== "mock") fail("Choose a valid payment method.", "INVALID_PROVIDER", 400);
      const db = getDb();
      const user = currentUser(db);
      const { booking } = participantBooking(db, user, bookingId);
      if (booking.customerId !== user.id) fail("Only the customer can pay for this booking.", "FORBIDDEN", 403);
      if (booking.status !== "COMPLETED") {
        fail("Payment opens once the worker marks the job complete.", "INVALID_STATE", 409);
      }
      if (booking.agreedPrice == null) fail("No agreed price on this booking.", "INVALID_STATE", 409);
      const existing = Object.values(db.payments).find(
        (p) => p.bookingId === booking.id && p.status === "pending"
      );
      const reference = existing?.reference ?? `PAY-${db.seq++}`;
      if (!existing) {
        db.payments[reference] = {
          reference,
          bookingId: booking.id,
          amount: booking.agreedPrice,
          status: "pending",
          createdAt: nowIso(),
        };
        persist();
      }
      return { authorizationUrl: `/pay/${reference}`, reference, mock: true };
    },

    async verify(reference: string): Promise<Booking> {
      await delay(600);
      const db = getDb();
      const user = currentUser(db);
      const payment = db.payments[reference];
      if (!payment) fail("We couldn't find that payment reference.", "NOT_FOUND", 404);
      const { booking } = participantBooking(db, user, payment.bookingId);
      if (booking.customerId !== user.id) fail("Only the customer can confirm this payment.", "FORBIDDEN", 403);
      if (payment.status !== "paid") {
        if (booking.status !== "COMPLETED") {
          fail("This booking isn't ready for payment.", "INVALID_STATE", 409);
        }
        payment.status = "paid";
        booking.status = "PAID";
        booking.paidAt = nowIso();
        booking.paymentReference = payment.reference;
        touch(booking);
        persist();
      }
      return toBookingView(db, booking, user);
    },
  },

  uploads: {
    async image(file: File): Promise<UploadResult> {
      if (!file.type.startsWith("image/")) fail("Only image files are allowed.");
      if (file.size > 3 * 1024 * 1024) fail("Image is too large. Use a photo under 3MB.");
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new ApiError("Couldn't read that image. Try another one.", "UPLOAD_FAILED"));
        reader.readAsDataURL(file);
      });
      await delay(350);
      return { url };
    },
  },
};
