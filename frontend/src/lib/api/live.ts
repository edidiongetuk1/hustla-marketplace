import { ApiError } from "./error";
import { http } from "./http";
import type {
  AcceptBookingPayload,
  AuthSession,
  BankOption,
  Booking,
  CreateBookingPayload,
  CreatePaymentResult,
  HustlaApi,
  MeResponse,
  OnboardingPayload,
  OtpRequestResult,
  OtpVerifyResult,
  PayoutPayload,
  PaymentProviderOption,
  RatePayload,
  SearchQuery,
  SearchResult,
  SignupPayload,
  UploadResult,
  UploadPurpose,
  User,
  VerificationPayload,
  WaitlistPayload,
  WaitlistResult,
  WorkerMe,
  WorkerProfile,
} from "@/lib/types";

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export const liveApi: HustlaApi = {
  waitlist: {
    join(payload: WaitlistPayload) {
      return http<WaitlistResult>("/waitlist", { method: "POST", body: payload, skipAuth: true });
    },
  },
  auth: {
    requestOtp(email: string) {
      return http<OtpRequestResult>("/auth/otp/request", {
        method: "POST",
        body: { email },
        skipAuth: true,
      });
    },
    verifyOtp(email: string, code: string) {
      return http<OtpVerifyResult>("/auth/otp/verify", {
        method: "POST",
        body: { email, code },
        skipAuth: true,
      });
    },
    completeSignup(payload: SignupPayload) {
      return http<AuthSession>("/auth/signup/complete", {
        method: "POST",
        body: payload,
        skipAuth: true,
      });
    },
    me() {
      return http<MeResponse>("/auth/me");
    },
    updateMe(patch) {
      return http<User>("/me", { method: "PATCH", body: patch });
    },
  },
  workers: {
    search(params: SearchQuery) {
      return http<SearchResult>(
        `/workers/search${query({
          tradeId: params.tradeId,
          area: params.area,
          lat: params.lat,
          lng: params.lng,
          sort: params.sort,
        })}`
      );
    },
    get(id: string) {
      return http<WorkerProfile>(`/workers/${encodeURIComponent(id)}`);
    },
    me() {
      return http<WorkerMe>("/workers/me");
    },
    completeOnboarding(payload: OnboardingPayload) {
      return http<WorkerMe>("/workers/me", { method: "PUT", body: payload });
    },
    setAvailability(available: boolean) {
      return http<WorkerMe>("/workers/me/availability", {
        method: "PATCH",
        body: { available },
      });
    },
    submitVerification(payload: VerificationPayload) {
      return http<WorkerMe>("/workers/me/verification", { method: "POST", body: payload });
    },
    demoApprove() {
      return http<WorkerMe>("/workers/me/demo-approve", { method: "POST" });
    },
    async banks() {
      const res = await http<{ banks: BankOption[] }>("/workers/banks");
      return res.banks;
    },
    savePayout(payload: PayoutPayload) {
      return http<WorkerMe>("/workers/me/payout", { method: "POST", body: payload });
    },
  },
  bookings: {
    create(payload: CreateBookingPayload) {
      return http<Booking>("/bookings", { method: "POST", body: payload });
    },
    list() {
      return http<Booking[]>("/bookings");
    },
    get(id: string) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}`);
    },
    accept(id: string, payload: AcceptBookingPayload) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/accept`, {
        method: "POST",
        body: payload,
      });
    },
    decline(id: string, reason?: string) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/decline`, {
        method: "POST",
        body: { reason },
      });
    },
    start(id: string) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/start`, { method: "POST" });
    },
    complete(id: string) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/complete`, { method: "POST" });
    },
    cancel(id: string, reason?: string) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        body: { reason },
      });
    },
    dispute(id: string, reason: string) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/dispute`, {
        method: "POST",
        body: { reason },
      });
    },
    rate(id: string, payload: RatePayload) {
      return http<Booking>(`/bookings/${encodeURIComponent(id)}/rate`, {
        method: "POST",
        body: payload,
      });
    },
  },
  payments: {
    async providers() {
      const res = await http<{ providers: PaymentProviderOption[] }>("/payments/providers", { skipAuth: true });
      return res.providers;
    },
    initiate(bookingId: string, provider?: string) {
      return http<CreatePaymentResult>("/payments/initiate", {
        method: "POST",
        body: provider ? { bookingId, provider } : { bookingId },
      });
    },
    verify(reference: string) {
      return http<Booking>("/payments/verify", { method: "POST", body: { reference } });
    },
  },
  uploads: {
    image(file: File, purpose: UploadPurpose = "portfolio") {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("purpose", purpose);
      return http<UploadResult>("/uploads", { method: "POST", formData });
    },
  },
};

export { ApiError };
