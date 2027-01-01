// End-to-end API smoke test. Boots the server on a throwaway database + upload directory
// and walks the full Hustla contract: waitlist, OTP auth, signup, search, booking
// lifecycle, mock + Paystack + Flutterwave payments (signed webhooks, callback verify), two-sided
// ratings, onboarding, ID verification, uploads, privacy rules and the admin
// back-office (login, stats, verification review, disputes, worker suspension,
// bookings, payments ledger). Run with: pnpm smoke
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, type HustlaApp } from "../app.js";
import { loadConfig, type Config } from "../config.js";
import { payoutFor } from "../domain/money.js";

const PORT = 4319;
const BASE = `http://127.0.0.1:${PORT}`;
const OTP = "123456";

interface ApiResponse {
  status: number;
  body: any;
}

async function api(
  method: string,
  urlPath: string,
  opts: { token?: string; body?: unknown; form?: FormData; base?: string; headers?: Record<string, string> } = {}
): Promise<ApiResponse> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: RequestInit["body"] | undefined;
  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${opts.base ?? BASE}${urlPath}`, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}

function expectError(res: ApiResponse, status: number, code?: string): void {
  assert.equal(res.status, status, `expected HTTP ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.ok(res.body?.error?.message, "error response must include error.message");
  if (code) assert.equal(res.body.error.code, code, `expected code ${code}, got ${res.body.error.code}`);
}

function dateFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function pngForm(purpose: string, name = "photo.png"): FormData {
  const form = new FormData();
  form.append("file", new File([PNG_1X1], name, { type: "image/png" }));
  form.append("purpose", purpose);
  return form;
}

let step = 0;
function ok(label: string): void {
  step += 1;
  console.log(`  ok ${String(step).padStart(2, "0")}  ${label}`);
}

async function login(email: string, base = BASE): Promise<string> {
  const req = await api("POST", "/api/auth/otp/request", { base, body: { email } });
  assert.equal(req.status, 200, JSON.stringify(req.body));
  assert.equal(req.body.sent, true);
  assert.equal(req.body.devCode, OTP);
  assert.equal(req.body.expiresInSeconds, 300);
  const ver = await api("POST", "/api/auth/otp/verify", { base, body: { email, code: OTP } });
  assert.equal(ver.status, 200, JSON.stringify(ver.body));
  assert.equal(ver.body.status, "AUTHENTICATED");
  return ver.body.token as string;
}

// Runs the full contract test against a fresh database. By default that is a throwaway
// SQLite file + local upload directory; smoke-pg.ts passes a PostgreSQL DATABASE_URL.
export async function runSmoke(overrides: Partial<Config> = {}): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hustla-smoke-"));
  const base = loadConfig();
  const config: Config = {
    ...base,
    nodeEnv: "test",
    isProduction: false,
    port: PORT,
    databaseUrl: "",
    databasePath: path.join(tmpDir, "smoke.db"),
    uploadDir: path.join(tmpDir, "uploads"),
    publicUrl: BASE,
    frontendUrl: "http://localhost:3000",
    allowDemoApprove: true,
    admin: { email: "admin@hustla.ng", password: "smoke-admin-pass" },
    email: { ...base.email, provider: "console", brevoApiKey: "", fromEmail: "", fromName: "Hustla" },
    otp: { ...base.otp, devCode: OTP },
    idVerification: { provider: "manual" },
    payments: { ...base.payments, providers: ["mock"] },
    storage: {
      provider: "local",
      supabaseUrl: "",
      supabaseServiceRoleKey: "",
      publicBucket: "hustla-public",
      privateBucket: "hustla-private",
    },
    ...overrides,
  };

  step = 0;
  const { app, ctx }: HustlaApp = await createApp(config);
  const server = app.listen(PORT);
  try {
  console.log(`Hustla API smoke test against ${BASE} (${ctx.db.dialect} database)\n`);

  // --- Health ---
  const health = await api("GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.providers.email, "console");
  assert.equal(health.body.providers.payments, "mock");
  assert.equal(health.body.providers.idVerification, "manual");
  ok("health check reports providers");
  expectError(await api("GET", "/api/nope"), 404, "NOT_FOUND");
  ok("unknown endpoint returns JSON 404");

  // --- Waitlist ---
  const wl = await api("POST", "/api/waitlist", {
    body: { name: "Ngozi Test", phone: "0809 000 0001", role: "CUSTOMER", area: "Yaba" },
  });
  assert.equal(wl.status, 200);
  assert.deepEqual(wl.body, { ok: true, position: 1 });
  const wlAgain = await api("POST", "/api/waitlist", {
    body: { name: "Ngozi Test", phone: "+2348090000001", role: "CUSTOMER" },
  });
  assert.deepEqual(wlAgain.body, { ok: true, position: 1 });
  expectError(
    await api("POST", "/api/waitlist", { body: { name: "Ngozi Test", phone: "12345", role: "CUSTOMER" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/waitlist", { body: { name: "N", phone: "08090000002", role: "CUSTOMER" } }),
    400,
    "VALIDATION"
  );
  ok("waitlist join, idempotent position, validation");

  // --- Auth: existing customer ---
  expectError(await api("GET", "/api/auth/me"), 401, "UNAUTHORIZED");
  expectError(await api("GET", "/api/auth/me", { token: "not-a-jwt" }), 401, "UNAUTHORIZED");
  expectError(await api("POST", "/api/auth/otp/request", { body: { email: "not-an-email" } }), 400, "VALIDATION");
  const otpReq = await api("POST", "/api/auth/otp/request", { body: { email: "  Ada@Hustla.test " } });
  assert.equal(otpReq.status, 200);
  assert.equal(otpReq.body.devCode, OTP);
  expectError(
    await api("POST", "/api/auth/otp/verify", { body: { email: "ada@hustla.test", code: "000000" } }),
    400,
    "INVALID_OTP"
  );
  const adaLogin = await api("POST", "/api/auth/otp/verify", { body: { email: "ada@hustla.test", code: OTP } });
  assert.equal(adaLogin.status, 200);
  assert.equal(adaLogin.body.status, "AUTHENTICATED");
  assert.equal(adaLogin.body.user.name, "Adaeze Obi");
  assert.equal(adaLogin.body.user.email, "ada@hustla.test");
  assert.equal(adaLogin.body.user.phone, "+2348022220001");
  assert.equal(adaLogin.body.user.role, "CUSTOMER");
  const adaToken = adaLogin.body.token as string;

  const adaMe = await api("GET", "/api/auth/me", { token: adaToken });
  assert.equal(adaMe.status, 200);
  assert.equal(adaMe.body.user.id, "u_ada");
  assert.equal(adaMe.body.user.email, "ada@hustla.test");
  assert.equal(adaMe.body.workerProfile, null);
  ok("customer email code login + /auth/me");

  expectError(
    await api("POST", "/api/auth/signup/complete", {
      body: { signupToken: "bogus", name: "X Y", phone: "0809 111 0001", role: "WORKER" },
    }),
    400,
    "SIGNUP_EXPIRED"
  );
  const newOtp = await api("POST", "/api/auth/otp/verify", { body: { email: "tola@hustla.test", code: OTP } });
  assert.equal(newOtp.body.status, "NEEDS_PROFILE");
  const signupToken = newOtp.body.signupToken as string;
  expectError(
    await api("POST", "/api/auth/signup/complete", {
      body: { signupToken, name: "T", phone: "0809 111 0001", role: "WORKER" },
    }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/auth/signup/complete", {
      body: { signupToken, name: "Tola Ade", phone: "12345", role: "WORKER" },
    }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/auth/signup/complete", {
      body: { signupToken, name: "Tola Ade", phone: "0809 111 0001", role: "ADMIN" },
    }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/auth/signup/complete", {
      body: { signupToken, name: "Tola Ade", phone: "0802 222 0001", role: "WORKER" },
    }),
    409,
    "PHONE_IN_USE"
  );
  const newSignup = await api("POST", "/api/auth/signup/complete", {
    body: { signupToken, name: "Tola Ade", phone: "0809 111 0001", role: "WORKER" },
  });
  assert.equal(newSignup.status, 200);
  assert.equal(newSignup.body.user.email, "tola@hustla.test");
  assert.equal(newSignup.body.user.phone, "+2348091110001");
  assert.equal(newSignup.body.user.role, "WORKER");
  const newWorkerToken = newSignup.body.token as string;
  const newWorkerMe = await api("GET", "/api/workers/me", { token: newWorkerToken });
  assert.equal(newWorkerMe.status, 200);
  assert.equal(newWorkerMe.body.onboardingComplete, false);
  assert.equal(newWorkerMe.body.tradeId, null);
  assert.equal(newWorkerMe.body.verificationStatus, "UNVERIFIED");
  ok("new worker signup via email code -> signupToken -> account (phone collected) + worker shell");

  // Customer tokens cannot use worker endpoints; workers cannot book.
  expectError(await api("GET", "/api/workers/me", { token: adaToken }), 403, "FORBIDDEN");
  const emekaToken = await login("emeka@hustla.test");
  const aishaToken = await login("aisha@hustla.test");
  ok("demo worker logins (Emeka, Aisha)");

  // --- Search ---
  const search = await api("GET", "/api/workers/search?tradeId=plumber&area=Surulere");
  assert.equal(search.status, 200);
  assert.deepEqual(search.body.center, { lat: 6.4969, lng: 3.3481, label: "Surulere" });
  assert.ok(search.body.workers.length >= 2);
  assert.equal(search.body.workers[0].id, "w1");
  assert.ok(search.body.workers.every((w: any) => w.tradeId === "plumber" && w.verified === true));
  const distances = search.body.workers.map((w: any) => w.distanceKm);
  assert.deepEqual(distances, [...distances].sort((a, b) => a - b));
  assert.ok(!search.body.workers.some((w: any) => w.name === "Tola Ade"), "unverified workers must not be searchable");

  const byRating = await api("GET", "/api/workers/search?tradeId=plumber&area=Surulere&sort=rating");
  const ratings = byRating.body.workers.map((w: any) => w.rating ?? -1);
  assert.deepEqual(ratings, [...ratings].sort((a, b) => b - a));

  const byCoords = await api("GET", "/api/workers/search?tradeId=plumber&lat=6.5&lng=3.35");
  assert.equal(byCoords.status, 200);
  assert.ok(byCoords.body.center.label.length > 0);
  assert.ok(byCoords.body.workers.every((w: any) => typeof w.distanceKm === "number"));

  expectError(await api("GET", "/api/workers/search?tradeId=nope&area=Yaba"), 400, "VALIDATION");
  expectError(await api("GET", "/api/workers/search?tradeId=plumber&area=Atlantis"), 404, "AREA_NOT_FOUND");
  expectError(await api("GET", "/api/workers/search?tradeId=plumber"), 400, "VALIDATION");

  // Nationwide: a state name resolves to its main city, and the newer trades
  // (hairdresser, barber, Others) are searchable outside Lagos.
  const crossRiver = await api("GET", "/api/workers/search?tradeId=hairdresser&area=Cross%20River");
  assert.equal(crossRiver.status, 200);
  assert.deepEqual(crossRiver.body.center, { lat: 4.9757, lng: 8.3417, label: "Calabar" });
  assert.equal(crossRiver.body.workers[0].name, "Ekaette Effiong");
  assert.equal(crossRiver.body.workers[0].city, "Cross River");

  const calabarOther = await api("GET", "/api/workers/search?tradeId=other&area=Calabar");
  assert.equal(calabarOther.status, 200);
  assert.equal(calabarOther.body.workers[0].name, "Emmanuel Effiong");
  assert.equal(calabarOther.body.workers[0].tradeName, "Others");

  const kanoBarber = await api("GET", "/api/workers/search?tradeId=barber&area=Kano");
  assert.equal(kanoBarber.status, 200);
  assert.equal(kanoBarber.body.center.label, "Kano");
  assert.equal(kanoBarber.body.workers[0].name, "Yakubu Sani");

  const phPlumber = await api("GET", "/api/workers/search?tradeId=plumber&area=Port%20Harcourt");
  assert.equal(phPlumber.status, 200);
  assert.equal(phPlumber.body.center.label, "Port Harcourt");
  assert.ok(phPlumber.body.workers.some((w: any) => w.name === "Chukwudi Eze" && w.city === "Rivers"));

  const abujaTailor = await api("GET", "/api/workers/search?tradeId=tailor&area=FCT");
  assert.equal(abujaTailor.status, 200);
  assert.equal(abujaTailor.body.center.label, "Abuja");
  assert.ok(abujaTailor.body.workers.some((w: any) => w.name === "Fatima Abdullahi" && w.city === "FCT"));

  const profile = await api("GET", "/api/workers/w1");
  assert.equal(profile.status, 200);
  assert.equal(profile.body.name, "Emeka Okafor");
  assert.equal(profile.body.tradeName, "Plumber");
  assert.equal(profile.body.portfolio.length, 3);
  assert.equal(profile.body.reviews.length, 14);
  assert.ok(profile.body.reviews.every((r: any) => r.direction === "CUSTOMER_TO_WORKER"));
  assert.ok(!("userId" in profile.body) && !("phone" in profile.body), "public profile must not leak private fields");
  expectError(await api("GET", "/api/workers/wk_missing"), 404, "NOT_FOUND");
  ok("worker search (area, coords, sorting, errors) + public profile");

  // --- Booking lifecycle ---
  const tomorrow = dateFromNow(1);
  const bookingPayload = {
    workerId: "w1",
    description: "Kitchen tap is leaking badly under the sink cabinet.",
    address: "14 Bode Thomas Street, Surulere, Lagos",
    area: "Surulere",
    lat: 6.5005,
    lng: 3.3587,
    scheduledDate: tomorrow,
    scheduledTime: "10:00",
    budget: 9000,
  };
  expectError(
    await api("POST", "/api/bookings", { token: emekaToken, body: bookingPayload }),
    403,
    "FORBIDDEN"
  );
  expectError(
    await api("POST", "/api/bookings", { token: adaToken, body: { ...bookingPayload, description: "short" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/bookings", {
      token: adaToken,
      body: { ...bookingPayload, scheduledDate: dateFromNow(-1) },
    }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/bookings", { token: adaToken, body: { ...bookingPayload, budget: 100 } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/bookings", { token: adaToken, body: { ...bookingPayload, workerId: "wk_nope" } }),
    404,
    "NOT_FOUND"
  );
  expectError(
    await api("POST", "/api/bookings", { token: adaToken, body: { ...bookingPayload, lat: 200, lng: 3.3 } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/bookings", { token: adaToken, body: { ...bookingPayload, lng: undefined } }),
    400,
    "VALIDATION"
  );

  const created = await api("POST", "/api/bookings", { token: adaToken, body: bookingPayload });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const booking = created.body;
  assert.equal(booking.status, "REQUESTED");
  assert.equal(booking.viewerRole, "CUSTOMER");
  assert.match(booking.reference, /^HST-\d+$/);
  assert.equal(booking.agreedPrice, null);
  assert.equal(booking.commission, null);
  assert.equal(booking.address, bookingPayload.address);
  assert.equal(booking.lat, 6.5005);
  assert.equal(booking.lng, 3.3587);
  assert.equal(booking.customerPhone, "+2348022220001");

  const workerSeesRequested = await api("GET", `/api/bookings/${booking.id}`, { token: emekaToken });
  assert.equal(workerSeesRequested.status, 200);
  assert.equal(workerSeesRequested.body.viewerRole, "WORKER");
  assert.equal(workerSeesRequested.body.address, null, "address hidden from worker before accept");
  assert.equal(workerSeesRequested.body.lat, null, "location pin hidden from worker before accept");
  assert.equal(workerSeesRequested.body.lng, null, "location pin hidden from worker before accept");
  assert.equal(workerSeesRequested.body.customerPhone, null, "phone hidden from worker before accept");
  assert.equal(workerSeesRequested.body.counterpartyName, "Adaeze Obi");

  // Only participants can view.
  expectError(await api("GET", `/api/bookings/${booking.id}`, { token: aishaToken }), 403, "FORBIDDEN");
  expectError(await api("GET", "/api/bookings/b_missing", { token: adaToken }), 404, "NOT_FOUND");

  // Accept validations.
  expectError(
    await api("POST", `/api/bookings/${booking.id}/accept`, { token: adaToken, body: { price: 10000 } }),
    403,
    "FORBIDDEN"
  );
  expectError(
    await api("POST", `/api/bookings/${booking.id}/accept`, { token: emekaToken, body: { price: 100 } }),
    400,
    "VALIDATION"
  );
  const accepted = await api("POST", `/api/bookings/${booking.id}/accept`, {
    token: emekaToken,
    body: { price: 10000 },
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.status, "ACCEPTED");
  assert.equal(accepted.body.agreedPrice, 10000);
  assert.equal(accepted.body.commission, 1000);
  assert.equal(accepted.body.workerPayout, 9000);
  assert.ok(accepted.body.acceptedAt);
  assert.equal(accepted.body.address, bookingPayload.address, "worker sees address after accept");
  assert.equal(accepted.body.lat, 6.5005, "worker sees location pin after accept");
  assert.equal(accepted.body.lng, 3.3587, "worker sees location pin after accept");
  assert.equal(accepted.body.customerPhone, "+2348022220001", "worker sees phone after accept");
  expectError(
    await api("POST", `/api/bookings/${booking.id}/accept`, { token: emekaToken, body: { price: 10000 } }),
    409,
    "INVALID_STATE"
  );
  ok("booking request -> accept with 10% commission split + privacy reveal");

  // Wrong transitions.
  expectError(
    await api("POST", `/api/bookings/${booking.id}/complete`, { token: emekaToken }),
    409,
    "INVALID_STATE"
  );
  expectError(await api("POST", `/api/bookings/${booking.id}/start`, { token: adaToken }), 403, "FORBIDDEN");
  expectError(
    await api("POST", "/api/payments/initiate", { token: adaToken, body: { bookingId: booking.id } }),
    409,
    "INVALID_STATE"
  );

  const started = await api("POST", `/api/bookings/${booking.id}/start`, { token: emekaToken });
  assert.equal(started.body.status, "IN_PROGRESS");
  const completed = await api("POST", `/api/bookings/${booking.id}/complete`, { token: emekaToken });
  assert.equal(completed.body.status, "COMPLETED");
  ok("job start -> complete, invalid transitions rejected");

  // Payment (mock Paystack).
  expectError(
    await api("POST", "/api/payments/initiate", { token: emekaToken, body: { bookingId: booking.id } }),
    403,
    "FORBIDDEN"
  );
  const init = await api("POST", "/api/payments/initiate", { token: adaToken, body: { bookingId: booking.id } });
  assert.equal(init.status, 200, JSON.stringify(init.body));
  assert.equal(init.body.mock, true);
  assert.match(init.body.reference, /^PAY-\d+$/);
  assert.equal(init.body.authorizationUrl, `/pay/${init.body.reference}`);
  const mockProviders = await api("GET", "/api/payments/providers", { token: adaToken });
  assert.equal(mockProviders.status, 200);
  assert.deepEqual(mockProviders.body.providers, [{ id: "mock", label: "Test mode" }]);
  expectError(
    await api("POST", "/api/payments/initiate", { token: adaToken, body: { bookingId: booking.id, provider: "paystack" } }),
    400,
    "INVALID_PROVIDER"
  );
  const initAgain = await api("POST", "/api/payments/initiate", { token: adaToken, body: { bookingId: booking.id } });
  assert.equal(initAgain.body.reference, init.body.reference, "pending payment reference is reused");

  expectError(
    await api("POST", "/api/payments/verify", { token: emekaToken, body: { reference: init.body.reference } }),
    403,
    "FORBIDDEN"
  );
  expectError(
    await api("POST", "/api/payments/verify", { token: adaToken, body: { reference: "PAY-000000" } }),
    404,
    "NOT_FOUND"
  );
  const paid = await api("POST", "/api/payments/verify", {
    token: adaToken,
    body: { reference: init.body.reference },
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.status, "PAID");
  assert.equal(paid.body.paidAt != null, true);
  assert.equal(paid.body.paymentReference, init.body.reference);
  const paidAgain = await api("POST", "/api/payments/verify", {
    token: adaToken,
    body: { reference: init.body.reference },
  });
  assert.equal(paidAgain.status, 200);
  assert.equal(paidAgain.body.status, "PAID");

  const paymentRow = (await ctx.db.get<{ status: string; amount: number; commission: number; payout: number }>(
    "SELECT * FROM payments WHERE reference = ?",
    [init.body.reference]
  ))!;
  assert.equal(paymentRow.status, "paid");
  assert.equal(paymentRow.amount, 10000);
  assert.equal(paymentRow.commission, 1000);
  assert.equal(paymentRow.payout, 9000);
  ok("payment initiate -> verify -> PAID with recorded commission/payout");

  // Payout account for split payments (mock provider).
  expectError(await api("GET", "/api/workers/banks"), 401, "UNAUTHORIZED");
  const banks = await api("GET", "/api/workers/banks", { token: emekaToken });
  assert.equal(banks.status, 200, JSON.stringify(banks.body));
  assert.ok(Array.isArray(banks.body.banks) && banks.body.banks.length >= 15);
  assert.ok(banks.body.banks.some((b: any) => b.code === "057" && b.name === "Zenith Bank"));
  expectError(
    await api("POST", "/api/workers/me/payout", {
      token: adaToken,
      body: { bankCode: "057", accountNumber: "0123456789" },
    }),
    403,
    "FORBIDDEN"
  );
  expectError(await api("POST", "/api/workers/me/payout", { token: emekaToken, body: {} }), 400, "VALIDATION");
  expectError(
    await api("POST", "/api/workers/me/payout", { token: emekaToken, body: { bankCode: "057", accountNumber: "12345" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/workers/me/payout", {
      token: emekaToken,
      body: { bankCode: "999", accountNumber: "0123456789" },
    }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/workers/me/payout", {
      token: emekaToken,
      body: { bankCode: "057", accountNumber: "0000000000" },
    }),
    422,
    "PAYOUT_ACCOUNT_INVALID"
  );
  const meBeforePayout = await api("GET", "/api/workers/me", { token: emekaToken });
  assert.equal(meBeforePayout.body.payout, null, "no payout account until the worker sets one up");

  const payoutSaved = await api("POST", "/api/workers/me/payout", {
    token: emekaToken,
    body: { bankCode: "057", accountNumber: "0123 456 789" },
  });
  assert.equal(payoutSaved.status, 200, JSON.stringify(payoutSaved.body));
  const payout1 = payoutSaved.body.payout;
  assert.equal(payout1.bankCode, "057");
  assert.equal(payout1.bankName, "Zenith Bank");
  assert.equal(payout1.accountName, "VERIFIED ACCOUNT HOLDER");
  assert.equal(payout1.accountNumberMasked, "••••••6789");
  assert.equal(payout1.ready, true);
  assert.equal("accountNumber" in payout1, false, "the full account number is never returned");
  const workerPayoutRow = (await ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
  assert.equal(workerPayoutRow.account_number, "0123456789");
  const mockSubaccounts = JSON.parse(workerPayoutRow.subaccounts) as Record<string, { code: string; ref: string | null }>;
  assert.match(mockSubaccounts.mock.code, /^ACCT_mock_[0-9A-F]{10}$/);
  assert.equal(mockSubaccounts.mock.ref, null);

  const payoutUpdated = await api("POST", "/api/workers/me/payout", {
    token: emekaToken,
    body: { bankCode: "011", accountNumber: "9876543210" },
  });
  assert.equal(payoutUpdated.status, 200, JSON.stringify(payoutUpdated.body));
  assert.equal(payoutUpdated.body.payout.bankName, "First Bank");
  assert.equal(payoutUpdated.body.payout.accountNumberMasked, "••••••3210");
  const workerPayoutRow2 = (await ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
  assert.equal(workerPayoutRow2.subaccounts, workerPayoutRow.subaccounts, "an update keeps the same subaccount");
  const publicAfterPayout = await api("GET", "/api/workers/w1");
  assert.ok(!("payout" in publicAfterPayout.body) && !("accountNumber" in publicAfterPayout.body), "payout details stay private");
  ok("worker payout account: banks list, validation, name resolved, masked number, subaccount created + updated");

  // Two-sided ratings.
  expectError(
    await api("POST", `/api/bookings/${booking.id}/rate`, { token: adaToken, body: { rating: 6, comment: "" } }),
    400,
    "VALIDATION"
  );
  const ratedByCustomer = await api("POST", `/api/bookings/${booking.id}/rate`, {
    token: adaToken,
    body: { rating: 5, comment: "Fixed the leak in an hour. Excellent." },
  });
  assert.equal(ratedByCustomer.status, 200);
  assert.equal(ratedByCustomer.body.status, "RATED");
  assert.equal(ratedByCustomer.body.myReview.rating, 5);
  assert.equal(ratedByCustomer.body.myReview.direction, "CUSTOMER_TO_WORKER");
  assert.equal(ratedByCustomer.body.theirReview, null);
  expectError(
    await api("POST", `/api/bookings/${booking.id}/rate`, { token: adaToken, body: { rating: 4, comment: "" } }),
    409,
    "ALREADY_RATED"
  );
  const ratedByWorker = await api("POST", `/api/bookings/${booking.id}/rate`, {
    token: emekaToken,
    body: { rating: 5, comment: "Clear instructions, paid on time." },
  });
  assert.equal(ratedByWorker.status, 200);
  assert.equal(ratedByWorker.body.status, "RATED");
  assert.equal(ratedByWorker.body.myReview.direction, "WORKER_TO_CUSTOMER");
  assert.equal(ratedByWorker.body.myReview.authorName, "Emeka Okafor");
  assert.equal(ratedByWorker.body.theirReview.rating, 5);

  const customerViewAfter = await api("GET", `/api/bookings/${booking.id}`, { token: adaToken });
  assert.equal(customerViewAfter.body.myReview.direction, "CUSTOMER_TO_WORKER");
  assert.equal(customerViewAfter.body.theirReview.direction, "WORKER_TO_CUSTOMER");
  ok("two-sided ratings after payment, duplicate blocked");

  // Worker stats reflect the paid job.
  const emekaMe = await api("GET", "/api/workers/me", { token: emekaToken });
  assert.equal(emekaMe.status, 200);
  const paidRows = await ctx.db.all<{ agreed_price: number; paid_at: string }>(
    "SELECT agreed_price, paid_at FROM bookings WHERE worker_id = 'w1' AND paid_at IS NOT NULL"
  );
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthRows = paidRows.filter((row) => new Date(row.paid_at).getTime() >= monthStart.getTime());
  const expectedTotal = 58 + paidRows.length;
  assert.equal(emekaMe.body.stats.totalJobs, expectedTotal, "58 seeded + paid bookings");
  assert.equal(emekaMe.body.stats.thisMonthJobs, monthRows.length);
  assert.equal(
    emekaMe.body.stats.thisMonthEarnings,
    monthRows.reduce((sum, row) => sum + payoutFor(row.agreed_price), 0)
  );
  assert.equal(emekaMe.body.stats.ratingsCount, 15);
  const w1 = await api("GET", "/api/workers/w1");
  assert.equal(w1.body.jobsCompleted, expectedTotal);
  assert.equal(w1.body.ratingsCount, 15);
  assert.equal(w1.body.reviews[0].comment, "Fixed the leak in an hour. Excellent.");
  ok("worker stats + public rating updated from paid booking");

  // --- Decline / cancel / dispute flows ---
  const b2 = (await api("POST", "/api/bookings", { token: adaToken, body: bookingPayload })).body;
  const declined = await api("POST", `/api/bookings/${b2.id}/decline`, {
    token: emekaToken,
    body: { reason: "Fully booked this week" },
  });
  assert.equal(declined.body.status, "DECLINED");
  assert.equal(declined.body.declineReason, "Fully booked this week");
  expectError(
    await api("POST", `/api/bookings/${b2.id}/rate`, { token: adaToken, body: { rating: 5, comment: "" } }),
    409,
    "INVALID_STATE"
  );
  // Rating a non-paid booking is rejected (seeded REQUESTED booking HST-2044 belongs to Aisha).
  expectError(
    await api("POST", "/api/bookings/b_seed_4/rate", { token: adaToken, body: { rating: 5, comment: "" } }),
    409,
    "INVALID_STATE"
  );

  const b3 = (await api("POST", "/api/bookings", { token: adaToken, body: bookingPayload })).body;
  expectError(
    await api("POST", `/api/bookings/${b3.id}/dispute`, { token: adaToken, body: { reason: "Not started yet" } }),
    409,
    "INVALID_STATE"
  );
  const cancelled = await api("POST", `/api/bookings/${b3.id}/cancel`, {
    token: adaToken,
    body: { reason: "Changed my mind" },
  });
  assert.equal(cancelled.body.status, "CANCELLED");
  assert.equal(cancelled.body.cancelReason, "Changed my mind");

  const b4 = (await api("POST", "/api/bookings", { token: adaToken, body: bookingPayload })).body;
  await api("POST", `/api/bookings/${b4.id}/accept`, { token: emekaToken, body: { price: 8000 } });
  expectError(
    await api("POST", `/api/bookings/${b4.id}/dispute`, { token: adaToken, body: { reason: "bad" } }),
    400,
    "VALIDATION"
  );
  const disputed = await api("POST", `/api/bookings/${b4.id}/dispute`, {
    token: adaToken,
    body: { reason: "Worker stopped answering after accepting." },
  });
  assert.equal(disputed.body.status, "DISPUTED");
  assert.ok(disputed.body.disputedAt);
  expectError(
    await api("POST", `/api/bookings/${b4.id}/dispute`, { token: adaToken, body: { reason: "Again and again" } }),
    409,
    "INVALID_STATE"
  );
  ok("decline, cancel, dispute flows");

  // Booking list scoping + ordering.
  const adaList = await api("GET", "/api/bookings", { token: adaToken });
  assert.equal(adaList.status, 200);
  assert.ok(adaList.body.length >= 8);
  assert.ok(adaList.body.every((b: any) => b.viewerRole === "CUSTOMER"));
  const createdTimes = adaList.body.map((b: any) => new Date(b.createdAt).getTime());
  assert.deepEqual(createdTimes, [...createdTimes].sort((a, b) => b - a));
  const emekaList = await api("GET", "/api/bookings", { token: emekaToken });
  assert.ok(emekaList.body.every((b: any) => b.workerId === "w1" && b.viewerRole === "WORKER"));
  assert.ok(emekaList.body.some((b: any) => b.id === "b_seed_3"));
  ok("booking lists scoped to viewer and sorted newest first");

  // --- Onboarding + verification for the new worker ---
  const onboarding = {
    tradeId: "tiler",
    bio: "Precise floor and wall tiling across Ikeja and Maryland.",
    area: "Ikeja",
    lat: 6.6018,
    lng: 3.3515,
    rateFrom: 9000.4,
    photoUrl: null,
    portfolio: [{ id: "", url: null, label: "Living room floor tiles", color: "#c8f560" }],
  };
  expectError(
    await api("PUT", "/api/workers/me", { token: newWorkerToken, body: { ...onboarding, tradeId: "astronaut" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("PUT", "/api/workers/me", { token: newWorkerToken, body: { ...onboarding, bio: "too short" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("PUT", "/api/workers/me", { token: newWorkerToken, body: { ...onboarding, rateFrom: 100 } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/workers/me/verification", {
      token: newWorkerToken,
      body: { idType: "NIN", idNumber: "12345678901", documentUrl: "http://x/y.png" },
    }),
    400,
    "VALIDATION"
  );
  const onboarded = await api("PUT", "/api/workers/me", { token: newWorkerToken, body: onboarding });
  assert.equal(onboarded.status, 200, JSON.stringify(onboarded.body));
  assert.equal(onboarded.body.onboardingComplete, true);
  assert.equal(onboarded.body.rateFrom, 9000);
  assert.equal(onboarded.body.tradeId, "tiler");
  assert.equal(onboarded.body.portfolio.length, 1);
  assert.equal(onboarded.body.portfolio[0].label, "Living room floor tiles");
  ok("worker onboarding saved (trade, bio, area, rate, portfolio)");

  // Uploads: public portfolio image vs private ID document.
  const publicForm = pngForm("portfolio");
  expectError(await api("POST", "/api/uploads", { form: publicForm }), 401, "UNAUTHORIZED");
  const publicUpload = await api("POST", "/api/uploads", { token: newWorkerToken, form: pngForm("portfolio") });
  assert.equal(publicUpload.status, 200, JSON.stringify(publicUpload.body));
  assert.match(publicUpload.body.url, new RegExp(`^${BASE}/uploads/[0-9a-f-]+\\.png$`));
  const publicFetch = await fetch(publicUpload.body.url);
  assert.equal(publicFetch.status, 200);
  assert.equal(publicFetch.headers.get("content-type"), "image/png");
  assert.equal(publicFetch.headers.get("x-content-type-options"), "nosniff");

  const idUpload = await api("POST", "/api/uploads", { token: newWorkerToken, form: pngForm("id", "nin.png") });
  assert.equal(idUpload.status, 200, JSON.stringify(idUpload.body));
  assert.match(idUpload.body.url, new RegExp(`^${BASE}/private/[0-9a-f-]+\\.png$`));
  const privateFilename = idUpload.body.url.split("/").pop() as string;
  const privatePath = path.join(tmpDir, "private-uploads", privateFilename);
  assert.ok(fs.existsSync(privatePath), "ID document stored in private directory");
  const privateFetch = await fetch(idUpload.body.url);
  assert.equal(privateFetch.status, 404, "ID documents must never be served over HTTP");

  const badType = await api("POST", "/api/uploads", {
    token: newWorkerToken,
    form: (() => {
      const form = new FormData();
      form.append("file", new File(["hello"], "note.txt", { type: "text/plain" }));
      return form;
    })(),
  });
  expectError(badType, 400, "UPLOAD_FAILED");

  // A renamed non-image (HTML bytes declared as image/png) is rejected by magic-byte sniffing.
  const disguised = await api("POST", "/api/uploads", {
    token: newWorkerToken,
    form: (() => {
      const form = new FormData();
      form.append("file", new File(["<html><script>alert(1)</script></html>"], "photo.png", { type: "image/png" }));
      return form;
    })(),
  });
  expectError(disguised, 400, "UPLOAD_FAILED");

  // Customers cannot write to the private (ID document) storage area.
  expectError(await api("POST", "/api/uploads", { token: adaToken, form: pngForm("id", "id.png") }), 403, "FORBIDDEN");
  ok("uploads: public portfolio photo served with nosniff, private ID document not served, non-image and disguised file rejected");

  // Verification submission.
  expectError(
    await api("POST", "/api/workers/me/verification", {
      token: newWorkerToken,
      body: { idType: "NIN", idNumber: "12", documentUrl: idUpload.body.url },
    }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", "/api/workers/me/verification", {
      token: newWorkerToken,
      body: { idType: "NIN", idNumber: "12345678901", documentUrl: null },
    }),
    400,
    "VALIDATION"
  );
  const RAW_ID = "12345678901";
  const submitted = await api("POST", "/api/workers/me/verification", {
    token: newWorkerToken,
    body: { idType: "NIN", idNumber: RAW_ID, documentUrl: idUpload.body.url },
  });
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  assert.equal(submitted.body.verificationStatus, "PENDING");
  assert.equal(submitted.body.verificationNote, null);
  assert.ok(fs.existsSync(privatePath), "ID document kept only while manual review is pending");

  const verificationColumns = await ctx.db.columnNames("verifications");
  assert.ok(!verificationColumns.includes("id_number"), "raw ID number column must not exist");
  const pendingRow = (await ctx.db.get<Record<string, unknown>>(
    "SELECT * FROM verifications WHERE worker_id = (SELECT id FROM workers WHERE user_id = ?)",
    [newSignup.body.user.id]
  ))!;
  assert.equal(pendingRow.status, "PENDING");
  assert.equal(pendingRow.id_type, "NIN");
  assert.ok(String(pendingRow.document_ref).startsWith("private:"));

  // PENDING workers stay out of search.
  const tilerBefore = await api("GET", "/api/workers/search?tradeId=tiler&area=Ikeja");
  assert.ok(!tilerBefore.body.workers.some((w: any) => w.name === "Tola Ade"));
  ok("verification submitted -> PENDING, raw ID number never stored");

  // --- Admin back-office: login, overview stats, verification review ---
  const ADMIN_EMAIL = "admin@hustla.ng";
  const ADMIN_PASS = "smoke-admin-pass";
  expectError(await api("POST", "/api/admin/login", { body: { email: ADMIN_EMAIL } }), 400, "VALIDATION");
  expectError(
    await api("POST", "/api/admin/login", { body: { email: ADMIN_EMAIL, password: "wrong-password" } }),
    401,
    "INVALID_CREDENTIALS"
  );
  expectError(
    await api("POST", "/api/admin/login", { body: { email: "not-admin@hustla.ng", password: ADMIN_PASS } }),
    401,
    "INVALID_CREDENTIALS"
  );
  const adminLogin = await api("POST", "/api/admin/login", {
    body: { email: "  ADMIN@Hustla.ng ", password: ADMIN_PASS },
  });
  assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.body));
  assert.equal(adminLogin.body.email, ADMIN_EMAIL);
  assert.equal(adminLogin.body.expiresInSeconds, 43200);
  const adminToken = adminLogin.body.token as string;

  expectError(await api("GET", "/api/admin/me"), 401, "UNAUTHORIZED");
  expectError(await api("GET", "/api/admin/me", { token: adaToken }), 401, "UNAUTHORIZED");
  expectError(await api("GET", "/api/admin/stats", { token: adaToken }), 401, "UNAUTHORIZED");
  expectError(await api("GET", "/api/admin/verifications", { token: newWorkerToken }), 401, "UNAUTHORIZED");
  expectError(await api("GET", "/api/workers/me", { token: adminToken }), 401, "UNAUTHORIZED");
  const adminMe = await api("GET", "/api/admin/me", { token: adminToken });
  assert.equal(adminMe.status, 200);
  assert.equal(adminMe.body.email, ADMIN_EMAIL);
  ok("admin login, admin-only token; user tokens rejected by admin endpoints and vice versa");

  // Brute-force protection: 10 login attempts per IP per window, then 429 even with the right password.
  const bruteIp = { "X-Forwarded-For": "203.0.113.77" };
  for (let i = 0; i < 10; i++) {
    const attempt = await api("POST", "/api/admin/login", {
      headers: bruteIp,
      body: { email: ADMIN_EMAIL, password: `wrong-${i}` },
    });
    expectError(attempt, 401, "INVALID_CREDENTIALS");
  }
  expectError(
    await api("POST", "/api/admin/login", { headers: bruteIp, body: { email: ADMIN_EMAIL, password: ADMIN_PASS } }),
    429,
    "TOO_MANY_REQUESTS"
  );
  ok("admin login is rate-limited per IP (429 after 10 attempts)");

  // Overview stats mirror the database.
  const paidTotals = (await ctx.db.get<{ n: number; collected: number; commission: number; payouts: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS collected, COALESCE(SUM(commission), 0) AS commission,
            COALESCE(SUM(payout), 0) AS payouts FROM payments WHERE status = 'paid'`
  ))!;
  const stats = await api("GET", "/api/admin/stats", { token: adminToken });
  assert.equal(stats.status, 200, JSON.stringify(stats.body));
  assert.equal(stats.body.pendingVerifications, 1);
  assert.equal(stats.body.openDisputes, 1);
  assert.equal(stats.body.workers.pending, 1);
  assert.equal(
    stats.body.workers.total,
    stats.body.workers.unverified + stats.body.workers.pending + stats.body.workers.verified + stats.body.workers.rejected
  );
  assert.equal(stats.body.bookings.byStatus.DISPUTED, 1);
  assert.equal(
    stats.body.bookings.total,
    Object.values(stats.body.bookings.byStatus as Record<string, number>).reduce((sum, n) => sum + n, 0)
  );
  assert.equal(stats.body.users.total, stats.body.users.customers + stats.body.users.workers);
  assert.equal(stats.body.money.collected, paidTotals.collected);
  assert.equal(stats.body.money.commission, paidTotals.commission);
  assert.equal(stats.body.money.payouts, paidTotals.payouts);
  assert.equal(stats.body.money.paidCount, paidTotals.n);
  assert.ok(stats.body.money.collected >= 10000, "includes the paid booking from this run");
  ok("admin stats: users, workers, bookings, money, pending queue, open disputes");

  // Verification queue: PENDING list + authenticated view of the private ID document.
  const queue = await api("GET", "/api/admin/verifications", { token: adminToken });
  assert.equal(queue.status, 200, JSON.stringify(queue.body));
  const pendingTola = queue.body.verifications.find((v: any) => v.workerName === "Tola Ade");
  assert.ok(pendingTola, "new worker's pending verification appears in the queue");
  assert.equal(pendingTola.status, "PENDING");
  assert.equal(pendingTola.idType, "NIN");
  assert.equal(pendingTola.hasDocument, true);
  assert.equal(pendingTola.tradeId, "tiler");
  assert.equal(pendingTola.tradeName, "Tiler");
  assert.equal(pendingTola.area, "Ikeja");
  assert.equal(pendingTola.workerPhone, "+2348091110001");
  assert.equal(pendingTola.note, null);
  assert.ok(pendingTola.createdAt);
  assert.equal(pendingTola.reviewedAt, null);

  expectError(await api("GET", "/api/admin/verifications/abc/document", { token: adminToken }), 404, "NOT_FOUND");
  expectError(await api("GET", "/api/admin/verifications/99999/document", { token: adminToken }), 404, "NOT_FOUND");
  expectError(await api("GET", `/api/admin/verifications/${pendingTola.id}/document`), 401, "UNAUTHORIZED");
  expectError(
    await api("GET", `/api/admin/verifications/${pendingTola.id}/document`, { token: adaToken }),
    401,
    "UNAUTHORIZED"
  );
  const docRes = await fetch(`${BASE}/api/admin/verifications/${pendingTola.id}/document`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(docRes.status, 200);
  assert.equal(docRes.headers.get("content-type"), "image/png");
  assert.equal(docRes.headers.get("cache-control"), "no-store");
  assert.equal(docRes.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await docRes.arrayBuffer()), PNG_1X1);
  ok("admin verification queue lists pending worker; ID document viewable by admin only");

  // Approve -> VERIFIED, document deleted, worker goes live in search.
  expectError(await api("POST", `/api/admin/verifications/${pendingTola.id}/approve`, { token: adaToken }), 401, "UNAUTHORIZED");
  expectError(await api("POST", "/api/admin/verifications/99999/approve", { token: adminToken }), 404, "NOT_FOUND");
  const approvedAdmin = await api("POST", `/api/admin/verifications/${pendingTola.id}/approve`, { token: adminToken });
  assert.equal(approvedAdmin.status, 200, JSON.stringify(approvedAdmin.body));
  assert.equal(approvedAdmin.body.status, "VERIFIED");
  assert.equal(approvedAdmin.body.hasDocument, false);
  assert.equal(approvedAdmin.body.note, null);
  assert.ok(approvedAdmin.body.reviewedAt);
  assert.ok(!fs.existsSync(privatePath), "ID document deleted after admin approval");
  const approvedTolaMe = await api("GET", "/api/workers/me", { token: newWorkerToken });
  assert.equal(approvedTolaMe.body.verificationStatus, "VERIFIED");
  assert.equal(approvedTolaMe.body.verificationNote, null);
  expectError(
    await api("POST", `/api/admin/verifications/${pendingTola.id}/approve`, { token: adminToken }),
    409,
    "INVALID_STATE"
  );
  expectError(
    await api("POST", `/api/admin/verifications/${pendingTola.id}/reject`, {
      token: adminToken,
      body: { note: "Too late" },
    }),
    409,
    "INVALID_STATE"
  );
  expectError(
    await api("GET", `/api/admin/verifications/${pendingTola.id}/document`, { token: adminToken }),
    404,
    "NOT_FOUND"
  );
  const tilerAfterAdminApprove = await api("GET", "/api/workers/search?tradeId=tiler&area=Ikeja");
  const foundByAdmin = tilerAfterAdminApprove.body.workers.find((w: any) => w.name === "Tola Ade");
  assert.ok(foundByAdmin, "admin-approved worker is discoverable");
  assert.equal(foundByAdmin.verified, true);
  assert.equal(foundByAdmin.rateFrom, 9000);
  assert.equal(foundByAdmin.distanceKm, 0);
  const verifiedList = await api("GET", "/api/admin/verifications?status=VERIFIED", { token: adminToken });
  assert.ok(verifiedList.body.verifications.some((v: any) => v.id === pendingTola.id));
  expectError(await api("GET", "/api/admin/verifications?status=BOGUS", { token: adminToken }), 400, "VALIDATION");
  ok("admin approve -> VERIFIED, document deleted, worker discoverable, re-decision blocked");

  // Reject path: resubmission with a fresh document, rejected with a reason.
  const idUpload2 = await api("POST", "/api/uploads", { token: newWorkerToken, form: pngForm("id", "nin-2.png") });
  assert.equal(idUpload2.status, 200, JSON.stringify(idUpload2.body));
  const privatePath2 = path.join(tmpDir, "private-uploads", idUpload2.body.url.split("/").pop() as string);
  assert.ok(fs.existsSync(privatePath2), "second ID document stored privately");
  const submitted2 = await api("POST", "/api/workers/me/verification", {
    token: newWorkerToken,
    body: { idType: "NIN", idNumber: RAW_ID, documentUrl: idUpload2.body.url },
  });
  assert.equal(submitted2.status, 200, JSON.stringify(submitted2.body));
  assert.equal(submitted2.body.verificationStatus, "PENDING");
  const queue2 = await api("GET", "/api/admin/verifications", { token: adminToken });
  const pending2 = queue2.body.verifications.find((v: any) => v.workerName === "Tola Ade" && v.status === "PENDING");
  assert.ok(pending2, "resubmission appears as a new pending verification");
  assert.notEqual(pending2.id, pendingTola.id);
  assert.equal(pending2.hasDocument, true);
  expectError(
    await api("POST", `/api/admin/verifications/${pending2.id}/reject`, { token: adminToken, body: { note: "no" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", `/api/admin/verifications/${pending2.id}/reject`, {
      token: adminToken,
      body: { note: "x".repeat(301) },
    }),
    400,
    "VALIDATION"
  );
  const REJECT_NOTE = "Photo is blurry, please retake it in good light.";
  const rejectedAdmin = await api("POST", `/api/admin/verifications/${pending2.id}/reject`, {
    token: adminToken,
    body: { note: REJECT_NOTE },
  });
  assert.equal(rejectedAdmin.status, 200, JSON.stringify(rejectedAdmin.body));
  assert.equal(rejectedAdmin.body.status, "REJECTED");
  assert.equal(rejectedAdmin.body.note, REJECT_NOTE);
  assert.equal(rejectedAdmin.body.hasDocument, false);
  assert.ok(rejectedAdmin.body.reviewedAt);
  assert.ok(!fs.existsSync(privatePath2), "ID document deleted after admin rejection");
  const rejectedMe = await api("GET", "/api/workers/me", { token: newWorkerToken });
  assert.equal(rejectedMe.body.verificationStatus, "REJECTED");
  assert.equal(rejectedMe.body.verificationNote, REJECT_NOTE);
  const tilerWhileRejected = await api("GET", "/api/workers/search?tradeId=tiler&area=Ikeja");
  assert.ok(
    !tilerWhileRejected.body.workers.some((w: any) => w.name === "Tola Ade"),
    "rejected worker is not discoverable"
  );
  const rejectedList = await api("GET", "/api/admin/verifications?status=REJECTED", { token: adminToken });
  assert.ok(rejectedList.body.verifications.some((v: any) => v.id === pending2.id));
  const allVerifications = await api("GET", "/api/admin/verifications?status=ALL", { token: adminToken });
  assert.ok(allVerifications.body.verifications.some((v: any) => v.id === pendingTola.id));
  ok("admin reject with reason -> REJECTED + note shown to worker, document deleted");

  // Demo approve (resubmission): flips to VERIFIED, deletes the retained ID document, makes worker searchable.
  const idUpload3 = await api("POST", "/api/uploads", { token: newWorkerToken, form: pngForm("id", "nin-3.png") });
  assert.equal(idUpload3.status, 200, JSON.stringify(idUpload3.body));
  const privatePath3 = path.join(tmpDir, "private-uploads", idUpload3.body.url.split("/").pop() as string);
  const submitted3 = await api("POST", "/api/workers/me/verification", {
    token: newWorkerToken,
    body: { idType: "NIN", idNumber: RAW_ID, documentUrl: idUpload3.body.url },
  });
  assert.equal(submitted3.body.verificationStatus, "PENDING");
  assert.ok(fs.existsSync(privatePath3), "ID document kept only while manual review is pending");
  const approved = await api("POST", "/api/workers/me/demo-approve", { token: newWorkerToken });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.verificationStatus, "VERIFIED");
  assert.ok(!fs.existsSync(privatePath3), "ID document deleted once verification is decided");
  const decidedRow = (await ctx.db.get<Record<string, unknown>>(
    "SELECT * FROM verifications WHERE worker_id = (SELECT id FROM workers WHERE user_id = ?) ORDER BY id DESC LIMIT 1",
    [newSignup.body.user.id]
  ))!;
  assert.equal(decidedRow.status, "VERIFIED");
  assert.equal(decidedRow.document_ref, null);
  assert.ok(decidedRow.reviewed_at);

  const tilerAfter = await api("GET", "/api/workers/search?tradeId=tiler&area=Ikeja");
  const found = tilerAfter.body.workers.find((w: any) => w.name === "Tola Ade");
  assert.ok(found, "verified worker is now discoverable");
  assert.equal(found.verified, true);
  assert.equal(found.rateFrom, 9000);
  assert.equal(found.rating, null);
  assert.equal(found.ratingsCount, 0);
  assert.equal(found.distanceKm, 0);
  ok("demo-approve -> VERIFIED, ID document deleted, worker discoverable");

  if (ctx.db.dialect === "sqlite") {
    // Raw ID number must not appear anywhere in the SQLite files.
    for (const suffix of ["", "-wal"]) {
      const file = `${config.databasePath}${suffix}`;
      if (fs.existsSync(file)) {
        const bytes = fs.readFileSync(file);
        assert.equal(bytes.includes(Buffer.from(RAW_ID)), false, `raw ID number leaked into ${path.basename(file)}`);
      }
    }
  } else {
    const verifRows = await ctx.db.all("SELECT * FROM verifications");
    assert.equal(JSON.stringify(verifRows).includes(RAW_ID), false, "raw ID number leaked into verifications");
  }
  ok("database contains no trace of the raw ID number");

  // Availability toggle.
  const unavailable = await api("PATCH", "/api/workers/me/availability", {
    token: newWorkerToken,
    body: { available: false },
  });
  assert.equal(unavailable.body.available, false);
  const availableAgain = await api("PATCH", "/api/workers/me/availability", {
    token: newWorkerToken,
    body: { available: true },
  });
  assert.equal(availableAgain.body.available, true);
  ok("worker availability toggle");

  // --- Admin: disputes ---
  expectError(await api("GET", "/api/admin/disputes?status=nope", { token: adminToken }), 400, "VALIDATION");
  const openDisputesRes = await api("GET", "/api/admin/disputes", { token: adminToken });
  assert.equal(openDisputesRes.status, 200, JSON.stringify(openDisputesRes.body));
  const openB4 = openDisputesRes.body.disputes.find((d: any) => d.id === b4.id);
  assert.ok(openB4, "disputed booking appears in the open disputes queue");
  assert.equal(openB4.status, "DISPUTED");
  assert.equal(openB4.disputeReason, "Worker stopped answering after accepting.");
  assert.equal(openB4.statusBeforeDispute, "ACCEPTED");
  assert.equal(openB4.disputeOutcome, null);
  assert.equal(openB4.resolvedAt, null);
  assert.equal(openB4.customerName, "Adaeze Obi");
  assert.equal(openB4.workerId, "w1");
  assert.equal(openB4.agreedPrice, 8000);
  assert.equal(openB4.commission, 800);
  assert.equal(openB4.workerPayout, 7200);
  expectError(
    await api("POST", "/api/admin/disputes/b_missing/resolve", { token: adminToken, body: { outcome: "WORKER" } }),
    404,
    "NOT_FOUND"
  );
  expectError(
    await api("POST", `/api/admin/disputes/${b4.id}/resolve`, { token: adminToken, body: { outcome: "SPLIT" } }),
    400,
    "VALIDATION"
  );
  expectError(
    await api("POST", `/api/admin/disputes/${b4.id}/resolve`, { token: emekaToken, body: { outcome: "WORKER" } }),
    401,
    "UNAUTHORIZED"
  );

  // Favour worker -> booking restored to the status it had before the dispute.
  const restoredByAdmin = await api("POST", `/api/admin/disputes/${b4.id}/resolve`, {
    token: adminToken,
    body: { outcome: "WORKER", note: "Worker shared chat logs; customer went quiet." },
  });
  assert.equal(restoredByAdmin.status, 200, JSON.stringify(restoredByAdmin.body));
  assert.equal(restoredByAdmin.body.status, "ACCEPTED");
  assert.equal(restoredByAdmin.body.disputeOutcome, "WORKER");
  assert.equal(restoredByAdmin.body.disputeNote, "Worker shared chat logs; customer went quiet.");
  assert.ok(restoredByAdmin.body.resolvedAt);
  expectError(
    await api("POST", `/api/admin/disputes/${b4.id}/resolve`, { token: adminToken, body: { outcome: "DISMISSED" } }),
    409,
    "INVALID_STATE"
  );
  const openAfterResolve = await api("GET", "/api/admin/disputes", { token: adminToken });
  assert.ok(!openAfterResolve.body.disputes.some((d: any) => d.id === b4.id), "resolved dispute leaves the open queue");
  const resolvedList = await api("GET", "/api/admin/disputes?status=resolved", { token: adminToken });
  assert.ok(resolvedList.body.disputes.some((d: any) => d.id === b4.id && d.disputeOutcome === "WORKER"));
  const allDisputes = await api("GET", "/api/admin/disputes?status=all", { token: adminToken });
  assert.ok(allDisputes.body.disputes.some((d: any) => d.id === b4.id));

  // Reported again -> favour customer -> booking cancelled (refunds handled manually).
  const redisputed = await api("POST", `/api/bookings/${b4.id}/dispute`, {
    token: emekaToken,
    body: { reason: "Customer refused to let me in." },
  });
  assert.equal(redisputed.status, 200, JSON.stringify(redisputed.body));
  assert.equal(redisputed.body.status, "DISPUTED");
  const cancelledByAdmin = await api("POST", `/api/admin/disputes/${b4.id}/resolve`, {
    token: adminToken,
    body: { outcome: "CUSTOMER", note: "Refund approved; refunding the customer manually." },
  });
  assert.equal(cancelledByAdmin.status, 200, JSON.stringify(cancelledByAdmin.body));
  assert.equal(cancelledByAdmin.body.status, "CANCELLED");
  assert.equal(cancelledByAdmin.body.cancelReason, "Cancelled after dispute review");
  assert.ok(cancelledByAdmin.body.cancelledAt);
  assert.equal(cancelledByAdmin.body.disputeOutcome, "CUSTOMER");
  assert.equal(cancelledByAdmin.body.disputeNote, "Refund approved; refunding the customer manually.");
  assert.ok(cancelledByAdmin.body.resolvedAt);
  const customerSeesCancelled = await api("GET", `/api/bookings/${b4.id}`, { token: adaToken });
  assert.equal(customerSeesCancelled.body.status, "CANCELLED");
  ok("dispute outcomes: worker-favoured restores previous status, customer-favoured cancels booking");

  // --- Admin: workers (list, filters, suspend, availability) ---
  const allWorkersRes = await api("GET", "/api/admin/workers", { token: adminToken });
  assert.equal(allWorkersRes.status, 200, JSON.stringify(allWorkersRes.body));
  const emekaAdmin = allWorkersRes.body.workers.find((w: any) => w.id === "w1");
  assert.ok(emekaAdmin);
  assert.equal(emekaAdmin.name, "Emeka Okafor");
  assert.equal(emekaAdmin.phone, "+2348031110001");
  assert.equal(emekaAdmin.tradeId, "plumber");
  assert.equal(emekaAdmin.verificationStatus, "VERIFIED");
  assert.equal(emekaAdmin.suspended, false);
  const tolaAdmin = allWorkersRes.body.workers.find((w: any) => w.name === "Tola Ade");
  assert.ok(tolaAdmin);
  assert.equal(tolaAdmin.verificationStatus, "VERIFIED");
  assert.equal(tolaAdmin.tradeId, "tiler");
  assert.equal(tolaAdmin.rateFrom, 9000);
  assert.equal(tolaAdmin.area, "Ikeja");
  assert.equal(tolaAdmin.phone, "+2348091110001");
  const verifiedWorkers = await api("GET", "/api/admin/workers?status=VERIFIED", { token: adminToken });
  assert.ok(verifiedWorkers.body.workers.every((w: any) => w.verificationStatus === "VERIFIED"));
  assert.ok(verifiedWorkers.body.workers.some((w: any) => w.name === "Tola Ade"));
  const pendingWorkers = await api("GET", "/api/admin/workers?status=PENDING", { token: adminToken });
  assert.ok(pendingWorkers.body.workers.every((w: any) => w.verificationStatus === "PENDING"));
  const searchedWorkers = await api("GET", "/api/admin/workers?q=tola", { token: adminToken });
  assert.ok(searchedWorkers.body.workers.length >= 1);
  assert.ok(
    searchedWorkers.body.workers.every((w: any) => `${w.name} ${w.area} ${w.tradeName}`.toLowerCase().includes("tola"))
  );
  expectError(await api("GET", "/api/admin/workers?status=NOPE", { token: adminToken }), 400, "VALIDATION");
  expectError(await api("PATCH", "/api/admin/workers/wk_missing", { token: adminToken, body: { suspended: true } }), 404, "NOT_FOUND");
  expectError(await api("PATCH", "/api/admin/workers/w1", { token: adminToken, body: {} }), 400, "VALIDATION");

  const searchableBeforeSuspend = await api("GET", "/api/workers/search?tradeId=plumber&area=Surulere");
  assert.ok(searchableBeforeSuspend.body.workers.some((w: any) => w.id === "w1"));
  const suspendedRes = await api("PATCH", "/api/admin/workers/w1", { token: adminToken, body: { suspended: true } });
  assert.equal(suspendedRes.status, 200, JSON.stringify(suspendedRes.body));
  assert.equal(suspendedRes.body.suspended, true);
  assert.equal(suspendedRes.body.available, emekaAdmin.available);
  const searchWhileSuspended = await api("GET", "/api/workers/search?tradeId=plumber&area=Surulere");
  assert.ok(!searchWhileSuspended.body.workers.some((w: any) => w.id === "w1"), "suspended worker hidden from search");
  expectError(await api("GET", "/api/workers/w1"), 404, "NOT_FOUND");
  expectError(
    await api("POST", "/api/bookings", { token: adaToken, body: bookingPayload }),
    404,
    "NOT_FOUND"
  );
  const statsWhileSuspended = await api("GET", "/api/admin/stats", { token: adminToken });
  assert.equal(statsWhileSuspended.body.workers.suspended, 1);
  const workerViewWhileSuspended = await api("GET", "/api/workers/me", { token: emekaToken });
  assert.equal(workerViewWhileSuspended.status, 200, "suspended worker can still open their account");

  const unsuspendedRes = await api("PATCH", "/api/admin/workers/w1", { token: adminToken, body: { suspended: false } });
  assert.equal(unsuspendedRes.body.suspended, false);
  const searchAfterUnsuspend = await api("GET", "/api/workers/search?tradeId=plumber&area=Surulere");
  assert.ok(searchAfterUnsuspend.body.workers.some((w: any) => w.id === "w1"));
  assert.equal((await api("GET", "/api/workers/w1")).status, 200);
  const flippedAvailability = await api("PATCH", "/api/admin/workers/w1", {
    token: adminToken,
    body: { available: !emekaAdmin.available },
  });
  assert.equal(flippedAvailability.body.available, !emekaAdmin.available);
  assert.equal((await api("GET", "/api/workers/me", { token: emekaToken })).body.available, !emekaAdmin.available);
  await api("PATCH", "/api/admin/workers/w1", { token: adminToken, body: { available: emekaAdmin.available } });
  ok("admin workers: list/filter/search, suspend hides worker everywhere, unsuspend + availability toggle");

  // --- Admin: bookings ---
  expectError(await api("GET", "/api/admin/bookings?status=NOPE", { token: adminToken }), 400, "VALIDATION");
  const allBookingsRes = await api("GET", "/api/admin/bookings", { token: adminToken });
  assert.equal(allBookingsRes.status, 200, JSON.stringify(allBookingsRes.body));
  assert.ok(allBookingsRes.body.bookings.length >= 8);
  const b4Admin = allBookingsRes.body.bookings.find((b: any) => b.id === b4.id);
  assert.ok(b4Admin);
  assert.equal(b4Admin.status, "CANCELLED");
  assert.equal(b4Admin.agreedPrice, 8000);
  assert.equal(b4Admin.commission, 800);
  assert.equal(b4Admin.workerPayout, 7200);
  assert.equal(b4Admin.disputeOutcome, "CUSTOMER");
  assert.equal(b4Admin.customerName, "Adaeze Obi");
  assert.equal(b4Admin.workerName, "Emeka Okafor");
  const cancelledOnly = await api("GET", "/api/admin/bookings?status=CANCELLED", { token: adminToken });
  assert.ok(cancelledOnly.body.bookings.every((b: any) => b.status === "CANCELLED"));
  assert.ok(cancelledOnly.body.bookings.some((b: any) => b.id === b4.id));
  const ratedOnly = await api("GET", "/api/admin/bookings?status=RATED", { token: adminToken });
  assert.ok(ratedOnly.body.bookings.some((b: any) => b.id === booking.id));
  assert.ok(ratedOnly.body.bookings.every((b: any) => b.status === "RATED"));
  const refSearch = await api("GET", `/api/admin/bookings?q=${b4.reference}`, { token: adminToken });
  assert.ok(refSearch.body.bookings.some((b: any) => b.id === b4.id));
  const b4Detail = await api("GET", `/api/admin/bookings/${b4.id}`, { token: adminToken });
  assert.equal(b4Detail.status, 200);
  assert.equal(b4Detail.body.id, b4.id);
  assert.equal(b4Detail.body.address, bookingPayload.address);
  assert.equal(b4Detail.body.workerId, "w1");
  assert.equal(b4Detail.body.disputeReason, "Customer refused to let me in.");
  assert.equal(b4Detail.body.statusBeforeDispute, "ACCEPTED");
  expectError(await api("GET", "/api/admin/bookings/b_missing", { token: adminToken }), 404, "NOT_FOUND");
  ok("admin bookings: list, status + search filters, detail with dispute resolution");

  // --- Admin: payments ledger ---
  const ledger = await api("GET", "/api/admin/payments", { token: adminToken });
  assert.equal(ledger.status, 200, JSON.stringify(ledger.body));
  const ourPayment = ledger.body.payments.find((p: any) => p.reference === init.body.reference);
  assert.ok(ourPayment, "paid payment appears in the ledger");
  assert.equal(ourPayment.bookingId, booking.id);
  assert.equal(ourPayment.bookingReference, booking.reference);
  assert.equal(ourPayment.customerName, "Adaeze Obi");
  assert.equal(ourPayment.workerName, "Emeka Okafor");
  assert.equal(ourPayment.amount, 10000);
  assert.equal(ourPayment.commission, 1000);
  assert.equal(ourPayment.payout, 9000);
  assert.equal(ourPayment.status, "paid");
  assert.equal(ourPayment.provider, "mock");
  assert.ok(ourPayment.paidAt);
  assert.equal(ledger.body.totals.collected, paidTotals.collected);
  assert.equal(ledger.body.totals.commission, paidTotals.commission);
  assert.equal(ledger.body.totals.payouts, paidTotals.payouts);
  assert.equal(ledger.body.totals.collected - ledger.body.totals.commission, ledger.body.totals.payouts);
  const paidLedger = await api("GET", "/api/admin/payments?status=paid", { token: adminToken });
  assert.ok(paidLedger.body.payments.every((p: any) => p.status === "paid"));
  assert.ok(paidLedger.body.payments.some((p: any) => p.reference === init.body.reference));
  const pendingLedger = await api("GET", "/api/admin/payments?status=pending", { token: adminToken });
  assert.ok(pendingLedger.body.payments.every((p: any) => p.status === "pending"));
  assert.equal(pendingLedger.body.totals.collected, ledger.body.totals.collected, "totals always cover paid payments");
  expectError(await api("GET", "/api/admin/payments?status=bogus", { token: adminToken }), 400, "VALIDATION");
  ok("admin payments ledger: rows, paid totals, status filters");

  // Profile name update mirrors onto the worker record.
  const renamed = await api("PATCH", "/api/me", { token: emekaToken, body: { name: "Emeka O. Okafor" } });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.name, "Emeka O. Okafor");
  const renamedProfile = await api("GET", "/api/workers/w1");
  assert.equal(renamedProfile.body.name, "Emeka O. Okafor");
  expectError(await api("PATCH", "/api/me", { token: emekaToken, body: { name: "E" } }), 400, "VALIDATION");
  ok("PATCH /me updates name on user + worker");

  // Malformed JSON body.
  const malformed = await fetch(`${BASE}/api/waitlist`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not json",
  });
  assert.equal(malformed.status, 400);
  const malformedBody = (await malformed.json()) as { error?: { code?: string } };
  assert.equal(malformedBody.error?.code, "BAD_REQUEST");
  ok("malformed JSON returns BAD_REQUEST");

  // --- Paystack live path: real provider client + signed webhooks ---
  // Mock mode has no webhook.
  expectError(
    await api("POST", "/api/payments/webhook", { body: { event: "charge.success", data: {} } }),
    404,
    "NOT_FOUND"
  );
  ok("mock mode: payments webhook not configured");

  const PAYSTACK_SECRET = "sk_test_smoke_paystack_secret";
  const paystackState = {
    initCount: 0,
    verifyStatus: "success" as "success" | "failed" | "pending",
    verifyAmountOverride: null as number | null,
    initialized: new Map<string, number>(),
    initEmails: new Map<string, string>(),
    initPayloads: [] as Array<Record<string, any>>,
    bankCalls: 0,
    subaccountCreates: [] as Array<Record<string, any>>,
    subaccountUpdates: [] as Array<{ code: string; payload: Record<string, any> }>,
    nextSubaccount: 0,
    putNotFound: false,
  };
  const fakePaystack = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const send = (payload: unknown, status = 200): void => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      const readBody = (): Record<string, any> => JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (req.headers.authorization !== `Bearer ${PAYSTACK_SECRET}`) {
        send({ status: false, message: "Invalid key" }, 401);
        return;
      }
      if (req.method === "POST" && url.pathname === "/transaction/initialize") {
        const payload = readBody() as {
          reference: string;
          amount: number;
          email: string;
          subaccount?: string;
        };
        paystackState.initCount += 1;
        paystackState.initPayloads.push(payload);
        if (payload.subaccount === "ACCT_bad") {
          send({ status: false, message: "Subaccount does not exist" }, 400);
          return;
        }
        paystackState.initialized.set(payload.reference, payload.amount);
        paystackState.initEmails.set(payload.reference, payload.email);
        send({
          status: true,
          message: "Authorization URL created",
          data: {
            authorization_url: `https://checkout.paystack.test/${payload.reference}`,
            reference: payload.reference,
          },
        });
        return;
      }
      const verifyMatch = /^\/transaction\/verify\/(.+)$/.exec(url.pathname);
      if (req.method === "GET" && verifyMatch) {
        const reference = decodeURIComponent(verifyMatch[1]);
        const amount = paystackState.verifyAmountOverride ?? paystackState.initialized.get(reference) ?? 0;
        send({
          status: true,
          message: "Verification successful",
          data: { status: paystackState.verifyStatus, amount, currency: "NGN", reference },
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/bank") {
        paystackState.bankCalls += 1;
        send({
          status: true,
          message: "Banks fetched",
          data: [
            { name: "Zenith Bank", code: "057", active: true },
            { name: "Access Bank", code: "044", active: true },
            { name: "Access Bank", code: "044", active: true },
            { name: "First Bank", code: "011", active: true },
            { name: "Defunct Bank", code: "900", active: false },
            { name: "Deleted MFB", code: "901", is_deleted: true },
          ],
          meta: { total: 6, pageCount: 1, page: 1 },
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/bank/resolve") {
        const accountNumber = url.searchParams.get("account_number") ?? "";
        const bankCode = url.searchParams.get("bank_code") ?? "";
        if (accountNumber === "0000000000" || bankCode === "000") {
          send({ status: false, message: "Could not resolve account name. Check parameters or try again." }, 422);
          return;
        }
        send({
          status: true,
          message: "Account number resolved",
          data: { account_number: accountNumber, account_name: "EMEKA OKAFOR" },
        });
        return;
      }
      if (req.method === "POST" && url.pathname === "/subaccount") {
        const payload = readBody();
        paystackState.subaccountCreates.push(payload);
        paystackState.nextSubaccount += 1;
        send({
          status: true,
          message: "Subaccount created",
          data: {
            subaccount_code: `ACCT_ps_created_${paystackState.nextSubaccount}`,
            account_name: "EMEKA OKAFOR",
            business_name: payload.business_name,
            settlement_bank: payload.settlement_bank,
            account_number: payload.account_number,
            percentage_charge: payload.percentage_charge,
          },
        });
        return;
      }
      const subMatch = /^\/subaccount\/(.+)$/.exec(url.pathname);
      if (req.method === "PUT" && subMatch) {
        const code = decodeURIComponent(subMatch[1]);
        const payload = readBody();
        if (paystackState.putNotFound || code === "ACCT_missing") {
          send({ status: false, message: "Subaccount not found" }, 404);
          return;
        }
        paystackState.subaccountUpdates.push({ code, payload });
        send({
          status: true,
          message: "Subaccount updated",
          data: {
            subaccount_code: code,
            account_name: "EMEKA OKAFOR",
            business_name: payload.business_name,
            settlement_bank: payload.settlement_bank,
            account_number: payload.account_number,
            percentage_charge: payload.percentage_charge,
          },
        });
        return;
      }
      send({ status: false, message: "Not found" }, 404);
    });
  });

  await new Promise<void>((resolve) => fakePaystack.listen(0, "127.0.0.1", resolve));
  const fakeBase = `http://127.0.0.1:${(fakePaystack.address() as AddressInfo).port}`;
  const paystackConfig: Config = {
    ...config,
    port: 0,
    ...(ctx.db.dialect === "sqlite"
      ? { databaseUrl: "", databasePath: path.join(tmpDir, "paystack-smoke.db") }
      : {}),
    uploadDir: path.join(tmpDir, "paystack", "uploads"),
    payments: {
      providers: ["paystack"],
      paystackSecretKey: PAYSTACK_SECRET,
      paystackBaseUrl: fakeBase,
      flutterwaveSecretKey: "",
      flutterwaveSecretHash: "",
      flutterwaveBaseUrl: "",
    },
  };
  const paystackApp = await createApp(paystackConfig);
  const paystackServer = paystackApp.app.listen(0);
  if (!paystackServer.listening) {
    await new Promise<void>((resolve) => paystackServer.once("listening", resolve));
  }
  const psBase = `http://127.0.0.1:${(paystackServer.address() as AddressInfo).port}`;

  try {
    const psHealth = await api("GET", "/api/health", { base: psBase });
    assert.equal(psHealth.status, 200);
    assert.equal(psHealth.body.providers.payments, "paystack");
    assert.equal(psHealth.body.providers.database, ctx.db.dialect);

    const psCustomer = await login("ada@hustla.test", psBase);
    const psWorker = await login("emeka@hustla.test", psBase);
    const makeCompletedBooking = async (description: string, price: number): Promise<string> => {
      const createdRes = await api("POST", "/api/bookings", {
        base: psBase,
        token: psCustomer,
        body: {
          workerId: "w1",
          description,
          address: "14 Bode Thomas Street, Surulere, Lagos",
          area: "Surulere",
          scheduledDate: dateFromNow(2),
          scheduledTime: "11:00",
          budget: price,
        },
      });
      assert.equal(createdRes.status, 201, JSON.stringify(createdRes.body));
      const id = createdRes.body.id as string;
      const accepted = await api("POST", `/api/bookings/${id}/accept`, {
        base: psBase,
        token: psWorker,
        body: { price },
      });
      assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
      assert.equal((await api("POST", `/api/bookings/${id}/start`, { base: psBase, token: psWorker })).status, 200);
      assert.equal((await api("POST", `/api/bookings/${id}/complete`, { base: psBase, token: psWorker })).status, 200);
      return id;
    };
    const sign = (body: string, secret = PAYSTACK_SECRET): string =>
      crypto.createHmac("sha512", secret).update(body).digest("hex");
    const postWebhook = async (body: string, signature: string | null): Promise<ApiResponse> => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (signature) headers["x-paystack-signature"] = signature;
      const res = await fetch(`${psBase}/api/payments/webhook`, { method: "POST", headers, body });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return { status: res.status, body: parsed };
    };

    const booking1 = await makeCompletedBooking("Replace the bathroom sink trap and seal the pipe.", 15000);
    const init1 = await api("POST", "/api/payments/initiate", {
      base: psBase,
      token: psCustomer,
      body: { bookingId: booking1 },
    });
    assert.equal(init1.status, 200, JSON.stringify(init1.body));
    assert.equal(init1.body.mock, false);
    assert.equal(init1.body.authorizationUrl, `https://checkout.paystack.test/${init1.body.reference}`);
    assert.equal(paystackState.initEmails.get(init1.body.reference), "ada@hustla.test");

    const successBody = JSON.stringify({
      event: "charge.success",
      data: { id: 302961, status: "success", reference: init1.body.reference, amount: 15000 * 100, currency: "NGN" },
    });
    expectError(await postWebhook(successBody, null), 401, "INVALID_SIGNATURE");
    expectError(await postWebhook(successBody, sign(successBody, "wrong-secret")), 401, "INVALID_SIGNATURE");

    const hooked = await postWebhook(successBody, sign(successBody));
    assert.equal(hooked.status, 200, JSON.stringify(hooked.body));
    assert.deepEqual(hooked.body, { received: true });
    const afterHook = await api("GET", `/api/bookings/${booking1}`, { base: psBase, token: psCustomer });
    assert.equal(afterHook.status, 200);
    assert.equal(afterHook.body.status, "PAID");
    assert.equal(afterHook.body.paymentReference, init1.body.reference);
    const hookedRow = await paystackApp.ctx.db.get<{ status: string; provider: string; paid_at: string | null }>(
      "SELECT status, provider, paid_at FROM payments WHERE reference = ?",
      [init1.body.reference]
    );
    assert.equal(hookedRow?.status, "paid");
    assert.equal(hookedRow?.provider, "paystack");
    assert.ok(hookedRow?.paid_at);

    // Paystack retries webhooks: replay is a no-op; the browser callback verify agrees.
    const replay = await postWebhook(successBody, sign(successBody));
    assert.equal(replay.status, 200);
    const booking1Payments = await paystackApp.ctx.db.all<{ status: string }>(
      "SELECT status FROM payments WHERE booking_id = ?",
      [booking1]
    );
    assert.deepEqual(booking1Payments.map((row) => row.status), ["paid"]);
    const verifyAfterHook = await api("POST", "/api/payments/verify", {
      base: psBase,
      token: psCustomer,
      body: { reference: init1.body.reference },
    });
    assert.equal(verifyAfterHook.status, 200, JSON.stringify(verifyAfterHook.body));
    assert.equal(verifyAfterHook.body.status, "PAID");
    ok("Paystack webhook: signed charge.success marks PAID, replays idempotent, /verify agrees");

    const booking2 = await makeCompletedBooking("Rewire the kitchen socket and replace the switch.", 12000);
    const init2 = await api("POST", "/api/payments/initiate", {
      base: psBase,
      token: psCustomer,
      body: { bookingId: booking2 },
    });
    assert.equal(init2.status, 200, JSON.stringify(init2.body));
    assert.notEqual(init2.body.reference, init1.body.reference);

    const shortBody = JSON.stringify({
      event: "charge.success",
      data: { status: "success", reference: init2.body.reference, amount: 100, currency: "NGN" },
    });
    assert.equal((await postWebhook(shortBody, sign(shortBody))).status, 200);
    const stillCompleted = await api("GET", `/api/bookings/${booking2}`, { base: psBase, token: psCustomer });
    assert.equal(stillCompleted.body.status, "COMPLETED", "amount mismatch must not mark the booking paid");

    const failedBody = JSON.stringify({
      event: "charge.failed",
      data: { status: "failed", reference: init2.body.reference, amount: 12000 * 100, currency: "NGN" },
    });
    assert.equal((await postWebhook(failedBody, sign(failedBody))).status, 200);
    const failedRow = await paystackApp.ctx.db.get<{ status: string }>(
      "SELECT status FROM payments WHERE reference = ?",
      [init2.body.reference]
    );
    assert.equal(failedRow?.status, "failed");
    ok("Paystack webhook: amount mismatch ignored, charge.failed marks payment failed");

    // Browser callback path: fresh attempt, Paystack verify says success -> PAID.
    const init3 = await api("POST", "/api/payments/initiate", {
      base: psBase,
      token: psCustomer,
      body: { bookingId: booking2 },
    });
    assert.equal(init3.status, 200, JSON.stringify(init3.body));
    assert.notEqual(init3.body.reference, init2.body.reference, "new attempt gets a fresh reference");
    paystackState.verifyStatus = "success";
    const verified = await api("POST", "/api/payments/verify", {
      base: psBase,
      token: psCustomer,
      body: { reference: init3.body.reference },
    });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.status, "PAID");
    assert.equal(verified.body.paymentReference, init3.body.reference);
    assert.equal(paystackState.initCount, 3);

    // Paystack verify amount mismatch is rejected as failed.
    const booking3 = await makeCompletedBooking("Fit a new shower mixer and check the water pressure.", 7000);
    const init4 = await api("POST", "/api/payments/initiate", {
      base: psBase,
      token: psCustomer,
      body: { bookingId: booking3 },
    });
    assert.equal(init4.status, 200, JSON.stringify(init4.body));
    paystackState.verifyAmountOverride = 100;
    expectError(
      await api("POST", "/api/payments/verify", {
        base: psBase,
        token: psCustomer,
        body: { reference: init4.body.reference },
      }),
      409,
      "PAYMENT_FAILED"
    );
    paystackState.verifyAmountOverride = null;
    ok("Paystack checkout: initiate -> callback verify -> PAID; wrong amount rejected");

    // --- Payouts: banks, account resolution, subaccount create/update + split payments ---
    // Shared PostgreSQL runs keep the mock-mode payout saved earlier, so start from a clean slate.
    await paystackApp.ctx.db.run(
      `UPDATE workers SET bank_code = NULL, bank_name = NULL, account_number = NULL, account_name = NULL, subaccounts = NULL
       WHERE id = ?`,
      ["w1"]
    );
    // On shared PostgreSQL the worker was renamed earlier in this run; the subaccount uses the current name.
    const psWorkerName = ((await paystackApp.ctx.db.get<any>("SELECT name FROM workers WHERE id = ?", ["w1"]))!).name as string;
    const psBanks = await api("GET", "/api/workers/banks", { base: psBase, token: psWorker });
    assert.equal(psBanks.status, 200, JSON.stringify(psBanks.body));
    assert.deepEqual(
      psBanks.body.banks,
      [
        { code: "044", name: "Access Bank" },
        { code: "011", name: "First Bank" },
        { code: "057", name: "Zenith Bank" },
      ],
      "inactive/deleted banks dropped, duplicates removed, sorted by name"
    );
    assert.equal(paystackState.bankCalls, 1);
    assert.equal((await api("GET", "/api/workers/banks", { base: psBase, token: psWorker })).status, 200);
    assert.equal(paystackState.bankCalls, 1, "bank list is cached");
    expectError(
      await api("POST", "/api/workers/me/payout", {
        base: psBase,
        token: psWorker,
        body: { bankCode: "057", accountNumber: "0000000000" },
      }),
      422,
      "PAYOUT_ACCOUNT_INVALID"
    );
    const psRowBefore = (await paystackApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.equal(psRowBefore.subaccounts, null, "a rejected account must not be stored");

    const psPayout = await api("POST", "/api/workers/me/payout", {
      base: psBase,
      token: psWorker,
      body: { bankCode: "057", accountNumber: "0123456789" },
    });
    assert.equal(psPayout.status, 200, JSON.stringify(psPayout.body));
    assert.deepEqual(psPayout.body.payout, {
      bankCode: "057",
      bankName: "Zenith Bank",
      accountName: "EMEKA OKAFOR",
      accountNumberMasked: "••••••6789",
      ready: true,
    });
    assert.equal(paystackState.subaccountCreates.length, 1);
    assert.deepEqual(paystackState.subaccountCreates[0], {
      business_name: psWorkerName,
      settlement_bank: "057",
      account_number: "0123456789",
      percentage_charge: 10,
    });
    const psRowAfter = (await paystackApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.deepEqual(JSON.parse(psRowAfter.subaccounts), { paystack: { code: "ACCT_ps_created_1", ref: null } });
    assert.equal(psRowAfter.account_name, "EMEKA OKAFOR");
    ok("Paystack payout setup: banks list cached + filtered, bad account 422, subaccount created with 10% commission");

    // Split payment: the charge for booking4 goes out split to the worker's subaccount.
    const booking4 = await makeCompletedBooking("Replace the kitchen tap washer and tighten the mixer.", 15000);
    const init5 = await api("POST", "/api/payments/initiate", {
      base: psBase,
      token: psCustomer,
      body: { bookingId: booking4 },
    });
    assert.equal(init5.status, 200, JSON.stringify(init5.body));
    const splitPayload = paystackState.initPayloads[paystackState.initPayloads.length - 1];
    assert.equal(splitPayload.reference, init5.body.reference);
    assert.equal(splitPayload.amount, 15000 * 100);
    assert.equal(splitPayload.subaccount, "ACCT_ps_created_1");
    assert.equal(splitPayload.transaction_charge, 150000, "Hustla keeps exactly the recorded 10% commission (kobo)");
    assert.equal(splitPayload.bearer, "account");
    const splitSuccess = JSON.stringify({
      event: "charge.success",
      data: { status: "success", reference: init5.body.reference, amount: 15000 * 100, currency: "NGN" },
    });
    assert.equal((await postWebhook(splitSuccess, sign(splitSuccess))).status, 200);
    const splitBooking = await api("GET", `/api/bookings/${booking4}`, { base: psBase, token: psCustomer });
    assert.equal(splitBooking.body.status, "PAID");
    const splitPaymentRow = (await paystackApp.ctx.db.get<any>("SELECT * FROM payments WHERE reference = ?", [
      init5.body.reference,
    ]))!;
    assert.equal(splitPaymentRow.commission, 1500);
    assert.equal(splitPaymentRow.payout, 13500);

    // Updating payout details PUTs the existing subaccount instead of creating a second one.
    const psUpdated = await api("POST", "/api/workers/me/payout", {
      base: psBase,
      token: psWorker,
      body: { bankCode: "011", accountNumber: "9876543210" },
    });
    assert.equal(psUpdated.status, 200, JSON.stringify(psUpdated.body));
    assert.equal(psUpdated.body.payout.bankName, "First Bank");
    assert.equal(psUpdated.body.payout.accountNumberMasked, "••••••3210");
    assert.equal(paystackState.subaccountUpdates.length, 1);
    assert.equal(paystackState.subaccountUpdates[0].code, "ACCT_ps_created_1");
    assert.deepEqual(paystackState.subaccountUpdates[0].payload, {
      business_name: psWorkerName,
      settlement_bank: "011",
      account_number: "9876543210",
      percentage_charge: 10,
    });
    assert.equal(paystackState.subaccountCreates.length, 1, "an update must not create a second subaccount");
    ok("Paystack split payment: init carries subaccount + transaction_charge + bearer; payout update PUTs the subaccount");

    // Subaccount the provider forgot (404 on update) is recreated. A stale subaccount on a
    // fresh init (e.g. after switching Paystack keys) falls back to an unsplit payment so the
    // customer is never blocked.
    paystackState.putNotFound = true;
    const psRecreated = await api("POST", "/api/workers/me/payout", {
      base: psBase,
      token: psWorker,
      body: { bankCode: "044", accountNumber: "0123456789" },
    });
    paystackState.putNotFound = false;
    assert.equal(psRecreated.status, 200, JSON.stringify(psRecreated.body));
    assert.equal(paystackState.subaccountCreates.length, 2, "missing subaccount is recreated");
    const psRowRecreated = (await paystackApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.equal(JSON.parse(psRowRecreated.subaccounts).paystack.code, "ACCT_ps_created_2");
    assert.equal(psRowRecreated.bank_name, "Access Bank");

    await paystackApp.ctx.db.run(
      `UPDATE workers SET subaccounts = '{"paystack":{"code":"ACCT_bad","ref":null}}' WHERE id = ?`,
      ["w1"]
    );
    const booking5 = await makeCompletedBooking("Unblock the outside drain and test the flow.", 8000);
    const initsBefore = paystackState.initPayloads.length;
    const init6 = await api("POST", "/api/payments/initiate", {
      base: psBase,
      token: psCustomer,
      body: { bookingId: booking5 },
    });
    assert.equal(init6.status, 200, JSON.stringify(init6.body));
    const fallbackAttempts = paystackState.initPayloads.slice(initsBefore);
    assert.equal(fallbackAttempts.length, 2, "stale subaccount is rejected once, then retried unsplit");
    assert.equal(fallbackAttempts[0].subaccount, "ACCT_bad");
    assert.ok(!("subaccount" in fallbackAttempts[1]), "fallback payment is unsplit");
    assert.ok(!("transaction_charge" in fallbackAttempts[1]) && !("bearer" in fallbackAttempts[1]));
    assert.equal(fallbackAttempts[1].amount, 8000 * 100);
    ok("Paystack subaccount recovery: missing subaccount recreated; stale subaccount falls back to unsplit payment");
  } finally {
    paystackServer.close();
    try {
      await paystackApp.ctx.db.close();
    } catch {
      // ignore
    }
  }

  // --- Flutterwave live path: real provider client + verif-hash webhooks + split payouts ---
  const FLW_SECRET = "FLWSECK_TEST-smoke-flutterwave-secret";
  const FLW_HASH = "smoke-flutterwave-hash-9f3a";
  const flutterwaveState = {
    initPayloads: [] as Array<Record<string, any>>,
    initialized: new Map<string, number>(),
    verifyStatus: "successful" as "successful" | "failed" | "pending",
    verifyAmountOverride: null as number | null,
    bankCalls: 0,
    subaccountCreates: [] as Array<Record<string, any>>,
    subaccountUpdates: [] as Array<{ id: string; payload: Record<string, any> }>,
    subaccountListCalls: 0,
    subaccountIds: new Map<number, string>(),
    existingSubaccount: null as
      | { id: number; subaccount_id: string; account_bank: string; account_number: string; full_name: string }
      | null,
    nextSubaccount: 0,
    putNotFound: false,
  };
  const fakeFlutterwave = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const send = (payload: unknown, status = 200): void => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      const readBody = (): Record<string, any> => JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (req.headers.authorization !== `Bearer ${FLW_SECRET}`) {
        send({ status: "error", message: "Invalid authorization key" }, 401);
        return;
      }
      if (req.method === "POST" && url.pathname === "/v3/payments") {
        const payload = readBody();
        flutterwaveState.initPayloads.push(payload);
        const split = Array.isArray(payload.subaccounts) ? payload.subaccounts[0] : null;
        if (split?.id === "RS_bad") {
          send({ status: "error", message: "Subaccount not found" }, 400);
          return;
        }
        flutterwaveState.initialized.set(payload.tx_ref, payload.amount);
        send({
          status: "success",
          message: "Hosted Link",
          data: { link: `https://checkout.flutterwave.test/${payload.tx_ref}` },
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/v3/transactions/verify_by_reference") {
        const txRef = url.searchParams.get("tx_ref") ?? "";
        if (!flutterwaveState.initialized.has(txRef)) {
          send({ status: "error", message: `No transaction was found for this id - ${txRef}` }, 404);
          return;
        }
        send({
          status: "success",
          message: "Transaction fetched successfully",
          data: {
            status: flutterwaveState.verifyStatus,
            tx_ref: txRef,
            amount: flutterwaveState.verifyAmountOverride ?? flutterwaveState.initialized.get(txRef),
            currency: "NGN",
          },
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/v3/banks/NG") {
        flutterwaveState.bankCalls += 1;
        send({
          status: "success",
          message: "Banks fetched successfully",
          data: [
            { id: 1, code: "057", name: "Zenith Bank", active: true },
            { id: 2, code: "044", name: "Access Bank", active: true },
            { id: 3, code: "044", name: "Access Bank", active: true },
            { id: 4, code: "011", name: "First Bank", active: true },
            { id: 5, code: "900", name: "Defunct Bank", active: false },
            { id: 6, code: "901", name: "Deleted MFB", is_deleted: true },
          ],
        });
        return;
      }
      if (req.method === "POST" && url.pathname === "/v3/accounts/resolve") {
        const payload = readBody() as { account_number?: string; account_bank?: string };
        if (payload.account_number === "0000000000" || payload.account_bank === "000") {
          send({ status: "error", message: "Account not found" }, 400);
          return;
        }
        send({
          status: "success",
          message: "Account details fetched",
          data: { account_number: payload.account_number, account_name: "EMEKA OKAFOR" },
        });
        return;
      }
      if (req.method === "POST" && url.pathname === "/v3/subaccounts") {
        const payload = readBody();
        flutterwaveState.subaccountCreates.push(payload);
        const existing = flutterwaveState.existingSubaccount;
        if (
          existing &&
          existing.account_bank === payload.account_bank &&
          existing.account_number === payload.account_number
        ) {
          send({ status: "error", message: "A subaccount with the account number and bank already exists" }, 400);
          return;
        }
        flutterwaveState.nextSubaccount += 1;
        const n = flutterwaveState.nextSubaccount;
        flutterwaveState.subaccountIds.set(100 + n, `RS_flw_created_${n}`);
        send({
          status: "success",
          message: "Subaccount created",
          data: {
            id: 100 + n,
            subaccount_id: `RS_flw_created_${n}`,
            account_number: payload.account_number,
            account_bank: payload.account_bank,
            full_name: "EMEKA OKAFOR",
            business_name: payload.business_name,
          },
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/v3/subaccounts") {
        flutterwaveState.subaccountListCalls += 1;
        const bank = url.searchParams.get("account_bank") ?? "";
        const account = url.searchParams.get("account_number") ?? "";
        const existing = flutterwaveState.existingSubaccount;
        const rows: Array<Record<string, unknown>> = [
          { id: 777, subaccount_id: "RS_flw_other", account_bank: "057", account_number: "0000000000", full_name: "SOMEONE ELSE" },
        ];
        if (existing && existing.account_bank === bank && existing.account_number === account) {
          rows.push({ ...existing });
        }
        send({ status: "success", message: "Subaccounts fetched", data: rows });
        return;
      }
      const subMatch = /^\/v3\/subaccounts\/(.+)$/.exec(url.pathname);
      if (req.method === "PUT" && subMatch) {
        const id = decodeURIComponent(subMatch[1]);
        const payload = readBody();
        if (flutterwaveState.putNotFound || id === "999") {
          send({ status: "error", message: "Subaccount not found" }, 404);
          return;
        }
        flutterwaveState.subaccountUpdates.push({ id, payload });
        send({
          status: "success",
          message: "Subaccount updated",
          data: {
            id: Number(id),
            subaccount_id: flutterwaveState.subaccountIds.get(Number(id)) ?? flutterwaveState.existingSubaccount?.subaccount_id ?? `RS_flw_${id}`,
            full_name: "EMEKA OKAFOR",
            account_number: payload.account_number,
          },
        });
        return;
      }
      send({ status: "error", message: "Not found" }, 404);
    });
  });

  await new Promise<void>((resolve) => fakeFlutterwave.listen(0, "127.0.0.1", resolve));
  const flwFakeBase = `http://127.0.0.1:${(fakeFlutterwave.address() as AddressInfo).port}`;
  const flutterwaveConfig: Config = {
    ...config,
    port: 0,
    ...(ctx.db.dialect === "sqlite"
      ? { databaseUrl: "", databasePath: path.join(tmpDir, "flutterwave-smoke.db") }
      : {}),
    uploadDir: path.join(tmpDir, "flutterwave", "uploads"),
    payments: {
      providers: ["flutterwave"],
      paystackSecretKey: "",
      paystackBaseUrl: "",
      flutterwaveSecretKey: FLW_SECRET,
      flutterwaveSecretHash: FLW_HASH,
      flutterwaveBaseUrl: flwFakeBase,
    },
  };
  const flutterwaveApp = await createApp(flutterwaveConfig);
  const flutterwaveServer = flutterwaveApp.app.listen(0);
  if (!flutterwaveServer.listening) {
    await new Promise<void>((resolve) => flutterwaveServer.once("listening", resolve));
  }
  const flwApiBase = `http://127.0.0.1:${(flutterwaveServer.address() as AddressInfo).port}`;

  try {
    const flwHealth = await api("GET", "/api/health", { base: flwApiBase });
    assert.equal(flwHealth.status, 200);
    assert.equal(flwHealth.body.providers.payments, "flutterwave");

    const flwCustomer = await login("ada@hustla.test", flwApiBase);
    const flwWorker = await login("emeka@hustla.test", flwApiBase);
    const makeCompleted = async (description: string, price: number): Promise<string> => {
      const createdRes = await api("POST", "/api/bookings", {
        base: flwApiBase,
        token: flwCustomer,
        body: {
          workerId: "w1",
          description,
          address: "14 Bode Thomas Street, Surulere, Lagos",
          area: "Surulere",
          scheduledDate: dateFromNow(2),
          scheduledTime: "11:00",
          budget: price,
        },
      });
      assert.equal(createdRes.status, 201, JSON.stringify(createdRes.body));
      const id = createdRes.body.id as string;
      const accepted = await api("POST", `/api/bookings/${id}/accept`, {
        base: flwApiBase,
        token: flwWorker,
        body: { price },
      });
      assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
      assert.equal((await api("POST", `/api/bookings/${id}/start`, { base: flwApiBase, token: flwWorker })).status, 200);
      assert.equal((await api("POST", `/api/bookings/${id}/complete`, { base: flwApiBase, token: flwWorker })).status, 200);
      return id;
    };
    const postFlwWebhook = async (body: string, hash: string | null): Promise<ApiResponse> => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (hash) headers["verif-hash"] = hash;
      const res = await fetch(`${flwApiBase}/api/payments/webhook`, { method: "POST", headers, body });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return { status: res.status, body: parsed };
    };

    // Shared PostgreSQL runs keep the Paystack-mode payout saved earlier; start clean.
    await flutterwaveApp.ctx.db.run(
      `UPDATE workers SET bank_code = NULL, bank_name = NULL, account_number = NULL, account_name = NULL, subaccounts = NULL
       WHERE id = ?`,
      ["w1"]
    );

    const flwBooking1 = await makeCompleted("Unclog the kitchen sink and replace the trap seal.", 15000);
    const flwInit1 = await api("POST", "/api/payments/initiate", {
      base: flwApiBase,
      token: flwCustomer,
      body: { bookingId: flwBooking1 },
    });
    assert.equal(flwInit1.status, 200, JSON.stringify(flwInit1.body));
    assert.equal(flwInit1.body.mock, false);
    assert.equal(flwInit1.body.authorizationUrl, `https://checkout.flutterwave.test/${flwInit1.body.reference}`);
    const flwInitPayload1 = flutterwaveState.initPayloads[flutterwaveState.initPayloads.length - 1];
    assert.equal(flwInitPayload1.tx_ref, flwInit1.body.reference);
    assert.equal(flwInitPayload1.amount, 15000, "Flutterwave amount is in naira, not kobo");
    assert.equal(flwInitPayload1.currency, "NGN");
    assert.equal(flwInitPayload1.redirect_url, "http://localhost:3000/payments/callback");
    assert.equal(flwInitPayload1.customer.email, "ada@hustla.test");
    assert.ok(!("subaccounts" in flwInitPayload1), "no subaccount yet: unsplit payment");

    const flwSuccessBody = JSON.stringify({
      event: "charge.completed",
      data: { id: 88123, tx_ref: flwInit1.body.reference, status: "successful", amount: 15000, currency: "NGN" },
    });
    expectError(await postFlwWebhook(flwSuccessBody, null), 401, "INVALID_SIGNATURE");
    expectError(await postFlwWebhook(flwSuccessBody, "wrong-hash"), 401, "INVALID_SIGNATURE");
    expectError(await postFlwWebhook(flwSuccessBody, `${FLW_HASH}x`), 401, "INVALID_SIGNATURE");

    const flwHooked = await postFlwWebhook(flwSuccessBody, FLW_HASH);
    assert.equal(flwHooked.status, 200, JSON.stringify(flwHooked.body));
    assert.deepEqual(flwHooked.body, { received: true });
    const flwAfterHook = await api("GET", `/api/bookings/${flwBooking1}`, { base: flwApiBase, token: flwCustomer });
    assert.equal(flwAfterHook.status, 200);
    assert.equal(flwAfterHook.body.status, "PAID");
    assert.equal(flwAfterHook.body.paymentReference, flwInit1.body.reference);
    const flwHookedRow = await flutterwaveApp.ctx.db.get<{ status: string; provider: string; paid_at: string | null }>(
      "SELECT status, provider, paid_at FROM payments WHERE reference = ?",
      [flwInit1.body.reference]
    );
    assert.equal(flwHookedRow?.status, "paid");
    assert.equal(flwHookedRow?.provider, "flutterwave");
    assert.ok(flwHookedRow?.paid_at);

    // Webhooks are retried: replay is a no-op; the browser callback verify agrees.
    const flwReplay = await postFlwWebhook(flwSuccessBody, FLW_HASH);
    assert.equal(flwReplay.status, 200);
    const flwBooking1Payments = await flutterwaveApp.ctx.db.all<{ status: string }>(
      "SELECT status FROM payments WHERE booking_id = ?",
      [flwBooking1]
    );
    assert.deepEqual(flwBooking1Payments.map((row) => row.status), ["paid"]);
    const flwVerifyAfterHook = await api("POST", "/api/payments/verify", {
      base: flwApiBase,
      token: flwCustomer,
      body: { reference: flwInit1.body.reference },
    });
    assert.equal(flwVerifyAfterHook.status, 200, JSON.stringify(flwVerifyAfterHook.body));
    assert.equal(flwVerifyAfterHook.body.status, "PAID");
    ok("Flutterwave webhook: verif-hash checked, charge.completed marks PAID, replays idempotent, /verify agrees");

    const flwBooking2 = await makeCompleted("Replace the hallway light switch and dimmer.", 12000);
    const flwInit2 = await api("POST", "/api/payments/initiate", {
      base: flwApiBase,
      token: flwCustomer,
      body: { bookingId: flwBooking2 },
    });
    assert.equal(flwInit2.status, 200, JSON.stringify(flwInit2.body));
    assert.notEqual(flwInit2.body.reference, flwInit1.body.reference);

    const flwShortBody = JSON.stringify({
      event: "charge.completed",
      data: { status: "successful", tx_ref: flwInit2.body.reference, amount: 120, currency: "NGN" },
    });
    assert.equal((await postFlwWebhook(flwShortBody, FLW_HASH)).status, 200);
    const flwStillCompleted = await api("GET", `/api/bookings/${flwBooking2}`, { base: flwApiBase, token: flwCustomer });
    assert.equal(flwStillCompleted.body.status, "COMPLETED", "amount mismatch must not mark the booking paid");

    const flwIgnoredBody = JSON.stringify({
      event: "transfer.completed",
      data: { status: "successful", tx_ref: flwInit2.body.reference, amount: 12000, currency: "NGN" },
    });
    assert.equal((await postFlwWebhook(flwIgnoredBody, FLW_HASH)).status, 200);
    const flwRowStillPending = await flutterwaveApp.ctx.db.get<{ status: string }>(
      "SELECT status FROM payments WHERE reference = ?",
      [flwInit2.body.reference]
    );
    assert.equal(flwRowStillPending?.status, "pending", "events other than charge.completed are ignored");

    const flwFailedBody = JSON.stringify({
      event: "charge.completed",
      data: { status: "failed", tx_ref: flwInit2.body.reference, amount: 12000, currency: "NGN" },
    });
    assert.equal((await postFlwWebhook(flwFailedBody, FLW_HASH)).status, 200);
    const flwFailedRow = await flutterwaveApp.ctx.db.get<{ status: string }>(
      "SELECT status FROM payments WHERE reference = ?",
      [flwInit2.body.reference]
    );
    assert.equal(flwFailedRow?.status, "failed");
    ok("Flutterwave webhook: amount mismatch ignored, other events ignored, failed charge marks payment failed");

    // Browser callback path: fresh attempt, verify says successful -> PAID. Pending statuses
    // (including a checkout that never reached Flutterwave) stay PAYMENT_PENDING.
    const flwInit3 = await api("POST", "/api/payments/initiate", {
      base: flwApiBase,
      token: flwCustomer,
      body: { bookingId: flwBooking2 },
    });
    assert.equal(flwInit3.status, 200, JSON.stringify(flwInit3.body));
    assert.notEqual(flwInit3.body.reference, flwInit2.body.reference, "new attempt gets a fresh reference");
    flutterwaveState.verifyStatus = "pending";
    expectError(
      await api("POST", "/api/payments/verify", {
        base: flwApiBase,
        token: flwCustomer,
        body: { reference: flwInit3.body.reference },
      }),
      409,
      "PAYMENT_PENDING"
    );
    flutterwaveState.verifyStatus = "successful";
    flutterwaveState.initialized.delete(flwInit3.body.reference);
    expectError(
      await api("POST", "/api/payments/verify", {
        base: flwApiBase,
        token: flwCustomer,
        body: { reference: flwInit3.body.reference },
      }),
      409,
      "PAYMENT_PENDING"
    );
    flutterwaveState.initialized.set(flwInit3.body.reference, 12000);
    const flwVerified = await api("POST", "/api/payments/verify", {
      base: flwApiBase,
      token: flwCustomer,
      body: { reference: flwInit3.body.reference },
    });
    assert.equal(flwVerified.status, 200, JSON.stringify(flwVerified.body));
    assert.equal(flwVerified.body.status, "PAID");
    assert.equal(flwVerified.body.paymentReference, flwInit3.body.reference);

    // Verify amount mismatch is rejected as failed.
    const flwBooking3 = await makeCompleted("Fit a new shower mixer and check the water pressure.", 7000);
    const flwInit4 = await api("POST", "/api/payments/initiate", {
      base: flwApiBase,
      token: flwCustomer,
      body: { bookingId: flwBooking3 },
    });
    assert.equal(flwInit4.status, 200, JSON.stringify(flwInit4.body));
    flutterwaveState.verifyAmountOverride = 100;
    expectError(
      await api("POST", "/api/payments/verify", {
        base: flwApiBase,
        token: flwCustomer,
        body: { reference: flwInit4.body.reference },
      }),
      409,
      "PAYMENT_FAILED"
    );
    flutterwaveState.verifyAmountOverride = null;
    ok("Flutterwave checkout: initiate -> callback verify -> PAID; pending and wrong amount handled");

    // --- Payouts: banks, account resolution, subaccounts + split payments ---
    await flutterwaveApp.ctx.db.run(
      `UPDATE workers SET bank_code = NULL, bank_name = NULL, account_number = NULL, account_name = NULL, subaccounts = NULL
       WHERE id = ?`,
      ["w1"]
    );
    const flwWorkerRow = (await flutterwaveApp.ctx.db.get<any>("SELECT name FROM workers WHERE id = ?", ["w1"]))!;
    const flwWorkerName = flwWorkerRow.name as string;
    const flwBanks = await api("GET", "/api/workers/banks", { base: flwApiBase, token: flwWorker });
    assert.equal(flwBanks.status, 200, JSON.stringify(flwBanks.body));
    assert.deepEqual(
      flwBanks.body.banks,
      [
        { code: "044", name: "Access Bank" },
        { code: "011", name: "First Bank" },
        { code: "057", name: "Zenith Bank" },
      ],
      "inactive/deleted banks dropped, duplicates removed, sorted by name"
    );
    assert.equal(flutterwaveState.bankCalls, 1);
    assert.equal((await api("GET", "/api/workers/banks", { base: flwApiBase, token: flwWorker })).status, 200);
    assert.equal(flutterwaveState.bankCalls, 1, "bank list is cached");
    expectError(
      await api("POST", "/api/workers/me/payout", {
        base: flwApiBase,
        token: flwWorker,
        body: { bankCode: "057", accountNumber: "0000000000" },
      }),
      422,
      "PAYOUT_ACCOUNT_INVALID"
    );
    assert.equal(
      (await flutterwaveApp.ctx.db.get<any>("SELECT subaccounts FROM workers WHERE id = ?", ["w1"])).subaccounts,
      null,
      "a rejected account must not be stored"
    );

    const flwPayout = await api("POST", "/api/workers/me/payout", {
      base: flwApiBase,
      token: flwWorker,
      body: { bankCode: "057", accountNumber: "0123456789" },
    });
    assert.equal(flwPayout.status, 200, JSON.stringify(flwPayout.body));
    assert.deepEqual(flwPayout.body.payout, {
      bankCode: "057",
      bankName: "Zenith Bank",
      accountName: "EMEKA OKAFOR",
      accountNumberMasked: "••••••6789",
      ready: true,
    });
    assert.equal(flutterwaveState.subaccountCreates.length, 1);
    assert.deepEqual(flutterwaveState.subaccountCreates[0], {
      account_bank: "057",
      account_number: "0123456789",
      business_name: flwWorkerName,
      business_email: "emeka@hustla.test",
      business_mobile: "08031110001",
      country: "NG",
      split_type: "percentage",
      split_value: 0.1,
    });
    const flwRowAfter = (await flutterwaveApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.deepEqual(JSON.parse(flwRowAfter.subaccounts), {
      flutterwave: { code: "RS_flw_created_1", ref: "101" },
    });
    ok("Flutterwave payout setup: banks cached + filtered, bad account 422, subaccount created with worker mobile + ref");

    // Split payment: the charge goes out split to the worker's subaccount with a flat charge
    // so the Hustla account keeps exactly the recorded commission.
    const flwBooking4 = await makeCompleted("Replace the kitchen tap washer and tighten the mixer.", 15000);
    const flwInit5 = await api("POST", "/api/payments/initiate", {
      base: flwApiBase,
      token: flwCustomer,
      body: { bookingId: flwBooking4 },
    });
    assert.equal(flwInit5.status, 200, JSON.stringify(flwInit5.body));
    const flwSplitPayload = flutterwaveState.initPayloads[flutterwaveState.initPayloads.length - 1];
    assert.equal(flwSplitPayload.tx_ref, flwInit5.body.reference);
    assert.equal(flwSplitPayload.amount, 15000);
    assert.deepEqual(
      flwSplitPayload.subaccounts,
      [{ id: "RS_flw_created_1", transaction_charge_type: "flat", transaction_charge: 1500 }],
      "Hustla keeps exactly the recorded 10% commission (naira) as a flat transaction charge"
    );
    const flwSplitSuccess = JSON.stringify({
      event: "charge.completed",
      data: { status: "successful", tx_ref: flwInit5.body.reference, amount: 15000, currency: "NGN" },
    });
    assert.equal((await postFlwWebhook(flwSplitSuccess, FLW_HASH)).status, 200);
    const flwSplitBooking = await api("GET", `/api/bookings/${flwBooking4}`, { base: flwApiBase, token: flwCustomer });
    assert.equal(flwSplitBooking.body.status, "PAID");
    const flwSplitRow = (await flutterwaveApp.ctx.db.get<any>("SELECT * FROM payments WHERE reference = ?", [
      flwInit5.body.reference,
    ]))!;
    assert.equal(flwSplitRow.commission, 1500);
    assert.equal(flwSplitRow.payout, 13500);

    // Same bank again: PUT the subaccount by its numeric id instead of creating a new one.
    const flwUpdated = await api("POST", "/api/workers/me/payout", {
      base: flwApiBase,
      token: flwWorker,
      body: { bankCode: "057", accountNumber: "0123456780" },
    });
    assert.equal(flwUpdated.status, 200, JSON.stringify(flwUpdated.body));
    assert.equal(flwUpdated.body.payout.accountNumberMasked, "••••••6780");
    assert.equal(flutterwaveState.subaccountUpdates.length, 1);
    assert.equal(flutterwaveState.subaccountUpdates[0].id, "101");
    assert.deepEqual(flutterwaveState.subaccountUpdates[0].payload, {
      business_name: flwWorkerName,
      business_email: "emeka@hustla.test",
      account_number: "0123456780",
      split_type: "percentage",
      split_value: 0.1,
    });
    assert.equal(flutterwaveState.subaccountCreates.length, 1, "an update must not create a second subaccount");
    const flwRowUpdated = (await flutterwaveApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.deepEqual(JSON.parse(flwRowUpdated.subaccounts), {
      flutterwave: { code: "RS_flw_created_1", ref: "101" },
    });

    // Flutterwave cannot move a subaccount to another bank: changing banks recreates it.
    const flwBankChange = await api("POST", "/api/workers/me/payout", {
      base: flwApiBase,
      token: flwWorker,
      body: { bankCode: "011", accountNumber: "9876543210" },
    });
    assert.equal(flwBankChange.status, 200, JSON.stringify(flwBankChange.body));
    assert.equal(flwBankChange.body.payout.bankName, "First Bank");
    assert.equal(flutterwaveState.subaccountUpdates.length, 1, "cross-bank change must not PUT the old subaccount");
    assert.equal(flutterwaveState.subaccountCreates.length, 2);
    const flwRowBankChange = (await flutterwaveApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.deepEqual(JSON.parse(flwRowBankChange.subaccounts), {
      flutterwave: { code: "RS_flw_created_2", ref: "102" },
    });
    ok("Flutterwave split payment: flat subaccount split, same-bank update PUTs numeric id, bank change recreates");

    // Duplicate account (one subaccount per bank + account number): reuse the existing one.
    flutterwaveState.existingSubaccount = {
      id: 555,
      subaccount_id: "RS_flw_existing_555",
      account_bank: "044",
      account_number: "0123456789",
      full_name: "EMEKA OKAFOR",
    };
    const flwReused = await api("POST", "/api/workers/me/payout", {
      base: flwApiBase,
      token: flwWorker,
      body: { bankCode: "044", accountNumber: "0123456789" },
    });
    assert.equal(flwReused.status, 200, JSON.stringify(flwReused.body));
    assert.equal(flwReused.body.payout.bankName, "Access Bank");
    assert.equal(flutterwaveState.subaccountListCalls, 1, "duplicate create falls back to the subaccount list");
    const flwRowReused = (await flutterwaveApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.deepEqual(JSON.parse(flwRowReused.subaccounts), {
      flutterwave: { code: "RS_flw_existing_555", ref: "555" },
    });
    flutterwaveState.existingSubaccount = null;

    // Subaccount the provider forgot (404 on update) is recreated.
    flutterwaveState.putNotFound = true;
    const flwRecreated = await api("POST", "/api/workers/me/payout", {
      base: flwApiBase,
      token: flwWorker,
      body: { bankCode: "044", accountNumber: "1111111111" },
    });
    flutterwaveState.putNotFound = false;
    assert.equal(flwRecreated.status, 200, JSON.stringify(flwRecreated.body));
    assert.equal(flutterwaveState.subaccountCreates.length, 4, "missing subaccount is recreated");
    const flwRowRecreated = (await flutterwaveApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    assert.deepEqual(JSON.parse(flwRowRecreated.subaccounts), {
      flutterwave: { code: "RS_flw_created_3", ref: "103" },
    });

    // A stale subaccount on a fresh init (e.g. after switching Flutterwave keys or coming from
    // Paystack) falls back to an unsplit payment so the customer is never blocked.
    await flutterwaveApp.ctx.db.run(
      `UPDATE workers SET subaccounts = '{"flutterwave":{"code":"RS_bad","ref":"999"}}' WHERE id = ?`,
      ["w1"]
    );
    const flwBooking5 = await makeCompleted("Unblock the outside drain and test the flow.", 8000);
    const flwInitsBefore = flutterwaveState.initPayloads.length;
    const flwInit6 = await api("POST", "/api/payments/initiate", {
      base: flwApiBase,
      token: flwCustomer,
      body: { bookingId: flwBooking5 },
    });
    assert.equal(flwInit6.status, 200, JSON.stringify(flwInit6.body));
    const flwFallbackAttempts = flutterwaveState.initPayloads.slice(flwInitsBefore);
    assert.equal(flwFallbackAttempts.length, 2, "stale subaccount is rejected once, then retried unsplit");
    assert.deepEqual(flwFallbackAttempts[0].subaccounts, [
      { id: "RS_bad", transaction_charge_type: "flat", transaction_charge: 800 },
    ]);
    assert.ok(!("subaccounts" in flwFallbackAttempts[1]), "fallback payment is unsplit");
    assert.equal(flwFallbackAttempts[1].amount, 8000);
    ok("Flutterwave subaccount recovery: duplicate reused, missing recreated, stale falls back to unsplit");
  } finally {
    flutterwaveServer.close();
    try {
      await flutterwaveApp.ctx.db.close();
    } catch {
      // ignore
    }
  }

  // --- Multi-provider: the customer chooses Paystack or Flutterwave at checkout ---
  const multiConfig: Config = {
    ...config,
    port: 0,
    ...(ctx.db.dialect === "sqlite"
      ? { databaseUrl: "", databasePath: path.join(tmpDir, "multi-smoke.db") }
      : {}),
    uploadDir: path.join(tmpDir, "multi", "uploads"),
    payments: {
      providers: ["paystack", "flutterwave"],
      paystackSecretKey: PAYSTACK_SECRET,
      paystackBaseUrl: fakeBase,
      flutterwaveSecretKey: FLW_SECRET,
      flutterwaveSecretHash: FLW_HASH,
      flutterwaveBaseUrl: flwFakeBase,
    },
  };
  const multiApp = await createApp(multiConfig);
  const multiServer = multiApp.app.listen(0);
  if (!multiServer.listening) {
    await new Promise<void>((resolve) => multiServer.once("listening", resolve));
  }
  const multiBase = `http://127.0.0.1:${(multiServer.address() as AddressInfo).port}`;

  try {
    const multiHealth = await api("GET", "/api/health", { base: multiBase });
    assert.equal(multiHealth.status, 200);
    assert.equal(multiHealth.body.providers.payments, "paystack,flutterwave");
    const multiCustomer = await login("ada@hustla.test", multiBase);
    const multiWorker = await login("emeka@hustla.test", multiBase);
    const makeMultiCompleted = async (description: string, price: number): Promise<string> => {
      const createdRes = await api("POST", "/api/bookings", {
        base: multiBase,
        token: multiCustomer,
        body: {
          workerId: "w1",
          description,
          address: "14 Bode Thomas Street, Surulere, Lagos",
          area: "Surulere",
          scheduledDate: dateFromNow(2),
          scheduledTime: "11:00",
          budget: price,
        },
      });
      assert.equal(createdRes.status, 201, JSON.stringify(createdRes.body));
      const id = createdRes.body.id as string;
      const accepted = await api("POST", `/api/bookings/${id}/accept`, {
        base: multiBase,
        token: multiWorker,
        body: { price },
      });
      assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
      assert.equal((await api("POST", `/api/bookings/${id}/start`, { base: multiBase, token: multiWorker })).status, 200);
      assert.equal((await api("POST", `/api/bookings/${id}/complete`, { base: multiBase, token: multiWorker })).status, 200);
      return id;
    };
    const postMultiWebhook = async (
      body: string,
      headers: Record<string, string>
    ): Promise<ApiResponse> => {
      const res = await fetch(`${multiBase}/api/payments/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body,
      });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return { status: res.status, body: parsed };
    };

    // Shared PostgreSQL runs keep w1's payout from the Flutterwave-mode section; start clean.
    await multiApp.ctx.db.run(
      `UPDATE workers SET bank_code = NULL, bank_name = NULL, account_number = NULL, account_name = NULL, subaccounts = NULL
       WHERE id = ?`,
      ["w1"]
    );

    const multiProviders = await api("GET", "/api/payments/providers", {
      base: multiBase,
      token: multiCustomer,
    });
    assert.equal(multiProviders.status, 200, JSON.stringify(multiProviders.body));
    assert.deepEqual(multiProviders.body.providers, [
      { id: "paystack", label: "Paystack" },
      { id: "flutterwave", label: "Flutterwave" },
    ]);

    const multiBooking1 = await makeMultiCompleted("Replace the kitchen sink trap and seal the pipe.", 12000);
    expectError(
      await api("POST", "/api/payments/initiate", {
        base: multiBase,
        token: multiCustomer,
        body: { bookingId: multiBooking1, provider: "bogus" },
      }),
      400,
      "INVALID_PROVIDER"
    );

    // No provider given: the first enabled provider (Paystack) is used.
    const multiInitPs = await api("POST", "/api/payments/initiate", {
      base: multiBase,
      token: multiCustomer,
      body: { bookingId: multiBooking1 },
    });
    assert.equal(multiInitPs.status, 200, JSON.stringify(multiInitPs.body));
    assert.equal(multiInitPs.body.authorizationUrl, `https://checkout.paystack.test/${multiInitPs.body.reference}`);

    // Customer switches to Flutterwave before paying: the pending Paystack attempt is retired,
    // a fresh Flutterwave payment is created and confirmed through Flutterwave's verify.
    const multiInitFlw = await api("POST", "/api/payments/initiate", {
      base: multiBase,
      token: multiCustomer,
      body: { bookingId: multiBooking1, provider: "flutterwave" },
    });
    assert.equal(multiInitFlw.status, 200, JSON.stringify(multiInitFlw.body));
    assert.notEqual(multiInitFlw.body.reference, multiInitPs.body.reference);
    assert.equal(multiInitFlw.body.authorizationUrl, `https://checkout.flutterwave.test/${multiInitFlw.body.reference}`);
    const multiRows = await multiApp.ctx.db.all<{ reference: string; status: string; provider: string }>(
      "SELECT reference, status, provider FROM payments WHERE booking_id = ?",
      [multiBooking1]
    );
    const multiPsRow = multiRows.find((row) => row.reference === multiInitPs.body.reference);
    const multiFlwRow = multiRows.find((row) => row.reference === multiInitFlw.body.reference);
    assert.equal(multiPsRow?.provider, "paystack");
    assert.equal(multiPsRow?.status, "abandoned");
    assert.equal(multiFlwRow?.provider, "flutterwave");
    assert.equal(multiFlwRow?.status, "pending");

    // A correctly signed Paystack webhook must not settle a Flutterwave payment.
    const crossBody = JSON.stringify({
      event: "charge.success",
      data: { status: "success", reference: multiInitFlw.body.reference, amount: 12000 * 100, currency: "NGN" },
    });
    const crossSig = crypto.createHmac("sha512", PAYSTACK_SECRET).update(crossBody).digest("hex");
    assert.equal((await postMultiWebhook(crossBody, { "x-paystack-signature": crossSig })).status, 200);
    const afterCross = await multiApp.ctx.db.get<{ status: string }>(
      "SELECT status FROM payments WHERE reference = ?",
      [multiInitFlw.body.reference]
    );
    assert.equal(afterCross?.status, "pending", "a webhook from another provider must not settle the payment");
    // An unsigned/foreign-hash webhook is rejected.
    expectError(await postMultiWebhook(crossBody, {}), 401, "INVALID_SIGNATURE");

    const multiVerified = await api("POST", "/api/payments/verify", {
      base: multiBase,
      token: multiCustomer,
      body: { reference: multiInitFlw.body.reference },
    });
    assert.equal(multiVerified.status, 200, JSON.stringify(multiVerified.body));
    assert.equal(multiVerified.body.status, "PAID");
    assert.equal(multiVerified.body.paymentReference, multiInitFlw.body.reference);
    const paidMultiRow = await multiApp.ctx.db.get<{ provider: string }>(
      "SELECT provider FROM payments WHERE reference = ?",
      [multiInitFlw.body.reference]
    );
    assert.equal(paidMultiRow?.provider, "flutterwave");
    ok("multi-provider checkout: providers list, default + chosen provider initiate, webhook/verify routed by provider");

    // Payout setup creates a subaccount with every enabled provider, so whichever provider the
    // customer picks the charge splits to the worker.
    const psNextBefore = paystackState.nextSubaccount;
    const flwNextBefore = flutterwaveState.nextSubaccount;
    const psCreatesBefore = paystackState.subaccountCreates.length;
    const flwCreatesBefore = flutterwaveState.subaccountCreates.length;
    const multiPayout = await api("POST", "/api/workers/me/payout", {
      base: multiBase,
      token: multiWorker,
      body: { bankCode: "057", accountNumber: "0123456789" },
    });
    assert.equal(multiPayout.status, 200, JSON.stringify(multiPayout.body));
    assert.equal(multiPayout.body.payout.ready, true);
    assert.equal(paystackState.subaccountCreates.length, psCreatesBefore + 1, "Paystack subaccount created");
    assert.equal(flutterwaveState.subaccountCreates.length, flwCreatesBefore + 1, "Flutterwave subaccount created");
    const multiWorkerRow = (await multiApp.ctx.db.get<any>("SELECT * FROM workers WHERE id = ?", ["w1"]))!;
    const multiSubaccounts = JSON.parse(multiWorkerRow.subaccounts) as Record<string, { code: string; ref: string | null }>;
    assert.deepEqual(multiSubaccounts, {
      paystack: { code: `ACCT_ps_created_${psNextBefore + 1}`, ref: null },
      flutterwave: { code: `RS_flw_created_${flwNextBefore + 1}`, ref: String(100 + flwNextBefore + 1) },
    });

    const multiBooking2 = await makeMultiCompleted("Rewire the kitchen socket and replace the switch.", 12000);
    const multiSplitPsInit = await api("POST", "/api/payments/initiate", {
      base: multiBase,
      token: multiCustomer,
      body: { bookingId: multiBooking2, provider: "paystack" },
    });
    assert.equal(multiSplitPsInit.status, 200, JSON.stringify(multiSplitPsInit.body));
    const multiSplitPsPayload = paystackState.initPayloads[paystackState.initPayloads.length - 1];
    assert.equal(multiSplitPsPayload.subaccount, multiSubaccounts.paystack.code);
    assert.equal(multiSplitPsPayload.transaction_charge, 120000);
    assert.equal(multiSplitPsPayload.bearer, "account");

    const multiBooking3 = await makeMultiCompleted("Replace the hallway light switch and dimmer.", 14000);
    const multiSplitFlwInit = await api("POST", "/api/payments/initiate", {
      base: multiBase,
      token: multiCustomer,
      body: { bookingId: multiBooking3, provider: "flutterwave" },
    });
    assert.equal(multiSplitFlwInit.status, 200, JSON.stringify(multiSplitFlwInit.body));
    const multiSplitFlwPayload = flutterwaveState.initPayloads[flutterwaveState.initPayloads.length - 1];
    assert.deepEqual(multiSplitFlwPayload.subaccounts, [
      { id: multiSubaccounts.flutterwave.code, transaction_charge_type: "flat", transaction_charge: 1400 },
    ]);
    ok("multi-provider payout: one subaccount per provider, each checkout splits to its own subaccount");
  } finally {
    multiServer.close();
    try {
      await multiApp.ctx.db.close();
    } catch {
      // ignore
    }
    await new Promise<void>((resolve) => fakePaystack.close(() => resolve()));
    await new Promise<void>((resolve) => fakeFlutterwave.close(() => resolve()));
  }

  console.log(`\nAll ${step} smoke checks passed.`);
  } finally {
    server.close();
    try {
      await ctx.db.close();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runSmoke()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("\nSMOKE TEST FAILED:\n", error);
      process.exit(1);
    });
}
