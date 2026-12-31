# Hustla API (backend)

Standalone Node + TypeScript + Express server for the Hustla marketplace. It is completely separate from the customer/worker app (`../frontend`) and the admin app (`../admin`); the frontend talks to it only over HTTP.

For local development it persists to SQLite (`node:sqlite`, zero setup) and stores uploads on local disk. Setting `DATABASE_URL` switches to PostgreSQL (e.g. Supabase free tier) and `STORAGE_PROVIDER=supabase` switches uploads to Supabase Storage buckets; the same SQL runs on both databases through a small async adapter.

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:4000, seeds the demo dataset on first start
```

Other scripts:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start with hot reload (`tsx watch`) |
| `pnpm build` / `pnpm start` | Compile to `dist/` and run the compiled server |
| `pnpm typecheck` | TypeScript check only |
| `pnpm smoke` | Full HTTP contract test on a throwaway SQLite DB + local upload dir (47 checks) |
| `pnpm smoke:pg` | Same 47 checks against PostgreSQL (in-process PGlite over the real pg wire protocol) |
| `pnpm db:setup` | Prepare the configured database + storage: apply `db/schema.sql` to `DATABASE_URL` (or create the SQLite file) and create Supabase buckets if missing. Idempotent |
| `pnpm db:reset` | Delete the local SQLite database and uploaded files; next start re-seeds (refuses to run when `DATABASE_URL` is set) |

Copy `.env.example` to `.env` to override defaults. Everything works out of the box in dev.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` enables strict guards |
| `PORT` | `4000` | |
| `DATABASE_PATH` | `./data/hustla.db` | SQLite file (used when `DATABASE_URL` is empty) |
| `DATABASE_URL` | – | PostgreSQL connection string (e.g. Supabase). When set, the API uses PostgreSQL and applies `db/schema.sql` on startup |
| `JWT_SECRET` | dev placeholder | Must be ≥ 32 chars in production |
| `FRONTEND_URL` | `http://localhost:3000` | Allowed CORS origin + payment callback base |
| `ADMIN_URL` | `http://localhost:3001` | Where the admin app runs; added to the allowed CORS origins |
| `ADMIN_EMAIL` | `admin@hustla.ng` (dev only) | Back-office login email. Required in production |
| `ADMIN_PASSWORD` | `hustla-admin` (dev only) | Back-office login password, at least 8 characters. Required in production |
| `PUBLIC_URL` | `http://localhost:4000` | Base for uploaded image URLs |
| `CORS_ORIGINS` | – | Extra comma-separated origins |
| `EMAIL_PROVIDER` | `console` | `console` (logs to stdout) or `brevo` (Brevo transactional email) |
| `OTP_DEV_CODE` | `123456` (dev only) | Fixed code accepted for any email; forbidden in production |
| `OTP_EXPIRES_SECONDS` | `300` | |
| `OTP_RESEND_COOLDOWN_SECONDS` | `30` | |
| `OTP_MAX_ATTEMPTS` | `5` | |
| `BREVO_API_KEY` | – | Brevo API key. Required when `EMAIL_PROVIDER=brevo` |
| `EMAIL_FROM` / `EMAIL_FROM_NAME` | – / `Hustla` | Sender address (must be a verified sender in Brevo) / display name. `EMAIL_FROM` is required when `EMAIL_PROVIDER=brevo` |
| `BREVO_BASE_URL` | `https://api.brevo.com` | Override only for testing/proxies |
| `ID_VERIFY_PROVIDER` | `manual` | `manual` → PENDING for admin review; `auto` → instant regex check of the ID format |
| `ALLOW_DEMO_APPROVE` | `true` in dev | Enables `POST /api/workers/me/demo-approve` for demos; default off in production |
| `PAYMENT_PROVIDER` | `mock` | `mock` (hosted mock checkout page in the app), `paystack`, `flutterwave`, or a comma-separated list of real providers such as `paystack,flutterwave` (the app then shows a checkout popup so the customer picks one; a single provider goes straight to that checkout). `mock` cannot be combined with real providers |
| `PAYSTACK_SECRET_KEY` | – | Paystack secret key. Required when `PAYMENT_PROVIDER` includes `paystack` |
| `FLUTTERWAVE_SECRET_KEY` | – | Flutterwave secret key (dashboard → Settings → API keys; starts with `FLWSECK-` for the v3 API). Required when `PAYMENT_PROVIDER` includes `flutterwave` |
| `FLUTTERWAVE_SECRET_HASH` | – | Secret string you choose and paste into the Flutterwave dashboard webhook settings; Flutterwave returns it in the `verif-hash` header. Required when `PAYMENT_PROVIDER` includes `flutterwave` |
| `FLUTTERWAVE_BASE_URL` | `https://api.flutterwave.com` | Override only for testing/proxies |
| `STORAGE_PROVIDER` | `local` | `local` (disk) or `supabase` (Supabase Storage buckets) |
| `SUPABASE_URL` | – | Supabase Project URL. Required when `STORAGE_PROVIDER=supabase` |
| `SUPABASE_SERVICE_ROLE_KEY` | – | Supabase service_role key (server-side secret). Required when `STORAGE_PROVIDER=supabase` |
| `SUPABASE_PUBLIC_BUCKET` | `hustla-public` | Public bucket for portfolio photos/avatars |
| `SUPABASE_PRIVATE_BUCKET` | `hustla-private` | Private bucket for ID documents (never public; read only through the admin endpoint) |
| `UPLOAD_DIR` | `./data/uploads` | Local mode only: public images; ID documents go to a sibling `private-uploads/` that is never served |
| `MAX_UPLOAD_MB` | `3` | |

## API

All responses are JSON. Errors look like `{ "error": { "code": "INVALID_STATE", "message": "..." } }`. Auth is `Authorization: Bearer <token>`.

### Health
- `GET /api/health` → `{ ok, service, time, providers: { email, idVerification, payments, storage, database }, demoApprove }` (`providers.payments` is the enabled list, e.g. `mock`, `paystack`, or `paystack,flutterwave`)

### Waitlist
- `POST /api/waitlist` `{ name, phone, role?, area?, tradeId? }` → `{ ok: true, position }` (idempotent per phone)

### Auth (`/api/auth`)

Login is by email + 6-digit code. The phone number is collected once at sign-up as contact info (stored on the user, copied onto bookings, and shown to the worker only after they accept).

- `POST /otp/request` `{ email }` → `{ sent, devCode?, expiresInSeconds }` (emails the code; throttled per email)
- `POST /otp/verify` `{ email, code }` → `{ status: "AUTHENTICATED", token, user }` or `{ status: "NEEDS_PROFILE", signupToken }`
- `POST /signup/complete` `{ signupToken, name, phone, role }` → `{ token, user }` (workers also get an empty worker shell; `409 PHONE_IN_USE` if the phone already belongs to another account)
- `GET /me` → `{ user, workerProfile }`
- `PATCH /api/me` `{ name }` → updated user

### Workers (`/api/workers`)
- `GET /search?tradeId=&area=` or `?tradeId=&lat=&lng=` → `{ workers: WorkerSummary[], center }` — Verified + onboarded only, sorted by `sort=nearest|rating|available`. Covers Nigeria nationwide: `area` accepts a city, neighbourhood or state name (e.g. `Calabar`, `Cross River`, `Port Harcourt`, `FCT` resolves to the state's main city)
- `GET /me` → worker profile + stats (worker token), including `payout: { bankCode, bankName, accountName, accountNumberMasked, ready } | null`
- `PUT /me` → save onboarding (trade, bio, area, rateFrom, portfolio, photoUrl)
- `PATCH /me/availability` `{ available }`
- `GET /banks` (auth) → `{ banks: [{ code, name }] }` — Nigerian bank list for the payout picker (Paystack `/bank?currency=NGN` or Flutterwave `/v3/banks/NG`, cached 24h per server instance; 19-bank list in mock mode). With several providers enabled the list is the banks supported by all of them (codes unchanged, names from the first provider).
- `POST /me/payout` `{ bankCode, accountNumber }` (worker) → validates the 10-digit account number, resolves the account holder name with the bank, rejects accounts none of the enabled providers can resolve (`422 PAYOUT_ACCOUNT_INVALID`), then creates (or updates) the worker's provider subaccount with a 10% platform charge at **every** enabled provider, stores the bank details plus a `subaccounts` JSON map (`{ "<provider>": { code, ref } }`, one entry per enabled provider; `ref` is Flutterwave's numeric subaccount id) on the worker, and returns the updated worker profile (`payout.ready` is true only when every enabled provider has a subaccount code). Errors: `400 VALIDATION` (missing bank / bad account number / unknown bank code), `422 PAYOUT_ACCOUNT_INVALID` (bank could not resolve the account), `502 PAYOUT_PROVIDER_ERROR` / `PAYOUT_SUBACCOUNT_FAILED` / `BANKS_UNAVAILABLE` (provider unavailable). If the stored subaccount no longer exists at the provider (`PUT` returns 404) a new one is created automatically. Flutterwave specifics: the subaccount is created with the worker's phone as `business_mobile`; updating keeps the same subaccount when the bank is unchanged, a bank change creates a new one (Flutterwave cannot move subaccounts between banks), and a duplicate account already registered with Flutterwave ("already exists") is looked up and reused. Workers with a single-provider subaccount from earlier versions (old `subaccount_code` / `subaccount_ref` columns) are migrated into the `subaccounts` map automatically on startup.
- `POST /me/verification` `{ idType, idNumber, documentUrl }` → result only is stored; raw ID number is never persisted
- `POST /me/demo-approve` → marks pending verification Verified (only when `ALLOW_DEMO_APPROVE`)
- `GET /:id` → public worker profile with reviews (Verified only)

### Bookings (`/api/bookings`, auth required)
- `POST /` `{ workerId, description, address, date, time, budget?, area?, lat?, lng? }` → 201 booking. `lat`/`lng` are the optional job pin (both or neither; rounded to 6 decimals; invalid values → `400 VALIDATION`). The booking view returns `lat`/`lng` only when the address is visible (to the customer always, to the worker only after accepting) and `null` otherwise.
- `GET /` → the viewer's bookings, newest first
- `GET /:id`
- `POST /:id/accept` `{ price }` (worker) → reveals address + customer phone to the worker
- `POST /:id/decline` `{ reason? }` (worker)
- `POST /:id/start` / `POST /:id/complete` (worker)
- `POST /:id/cancel` `{ reason? }` (customer, while requested or accepted)
- `POST /:id/dispute` `{ reason }` (either participant, after accept)
- `POST /:id/rate` `{ rating 1-5, comment? }` (either participant, after payment, once per side)

Status flow: `REQUESTED → ACCEPTED → IN_PROGRESS → COMPLETED → PAID → RATED`, with `DECLINED`, `CANCELLED`, `DISPUTED` as terminal branches.

### Payments (`/api/payments`)

- `GET /providers` (public, no auth) → `{ providers: [{ id, label }] }` — the payment methods the customer can choose from (one per enabled provider: `mock` → "Test mode", `paystack` → "Paystack", `flutterwave` → "Flutterwave", in `PAYMENT_PROVIDER` order). The booking page calls this when the customer taps **Pay … now**: more than one option opens the "Choose how to pay" popup; one option goes straight to checkout.
- `POST /initiate` `{ bookingId, provider? }` (customer, booking must be COMPLETED) → `{ authorizationUrl, reference, mock }`. `provider` is the chosen provider id and defaults to the first enabled one (`400 INVALID_PROVIDER` for an unknown or disabled provider). Each new initiate retires the previous pending payment (except in mock mode) and creates a fresh one stamped with the chosen provider. Commission is 10%: `amount = price`, `commission = round(price * 0.1)`, `payout = price - commission`.
- `POST /verify` `{ reference }` (customer) → confirms with the provider stored on the payment row (`409 PAYMENT_UNAVAILABLE` if that provider is no longer enabled), marks the payment + booking PAID and returns the booking.
- `POST /webhook` — payment provider webhook (no bearer token). Each enabled provider is checked with its own proof: Paystack sends `x-paystack-signature` (HMAC-SHA512 of the raw body using `PAYSTACK_SECRET_KEY`); Flutterwave has no body signature — it sends the secret hash configured in its dashboard in the `verif-hash` header, which must equal `FLUTTERWAVE_SECRET_HASH` (compared in constant time). A valid webhook only settles a payment started with that same provider (anything else is acknowledged and ignored). Paystack `charge.success` / Flutterwave `charge.completed` (`status: "successful"`) marks the payment paid and the booking PAID after checking currency + exact amount (Paystack kobo, Flutterwave naira converted to kobo); a failed charge (`charge.failed` / `status: "failed"`) marks a pending payment failed; other Flutterwave events are ignored and acknowledged. Replays are idempotent (providers retry). Returns `404` while `PAYMENT_PROVIDER=mock`, `401 INVALID_SIGNATURE` for a missing/bad signature.

`mock` provider returns `authorizationUrl: "/pay/<reference>"` with `mock: true`; the frontend's existing `/pay/[reference]` page calls `verify`. `paystack` provider initialises a real Paystack transaction (NGN, kobo, `callback_url` `<FRONTEND_URL>/payments/callback`) and verifies it server-side; `flutterwave` provider initialises a Flutterwave v3 hosted checkout (`POST /v3/payments`, amount in naira, `redirect_url` `<FRONTEND_URL>/payments/callback`, returns the `tx_ref` as the reference) and verifies it with `verify_by_reference` (a transaction Flutterwave has never seen counts as pending). Card data never reaches this server. The webhook is the authoritative confirmation, so a charge still settles if the customer closes the browser before the callback runs; `/verify` stays as the fast path for the callback page, and both paths converge on the same guarded `COMPLETED → PAID` transition.

**Split payments (automatic worker payout).** When the booking's worker has a payout subaccount **at the chosen provider**, `/initiate` sends a split, so the worker's bank receives the payout automatically and the Hustla account keeps exactly the recorded 10% commission. Paystack: `subaccount`, `bearer: "account"` and `transaction_charge` = commission in kobo (overrides the subaccount percentage). Flutterwave: `subaccounts: [{ id, transaction_charge_type: "flat", transaction_charge: commission in naira }]`. Workers without a payout account for that provider (e.g. they saved it before the second provider was enabled) are charged unsplit and settled manually. If the provider rejects the split (HTTP 4xx — e.g. a stale or disabled subaccount after switching keys or providers) the charge is retried once without the split so the customer is never blocked; that payment then stays in the main account for manual settlement. Split setup failure is logged as a warning with the payment reference. Mock mode mirrors the payout endpoints (bank list, `0000000000` rejected with `PAYOUT_ACCOUNT_INVALID`, deterministic `ACCT_mock_…` subaccount codes) without moving money.

### Uploads
- `POST /api/uploads` (auth) — multipart `file` + `purpose` (`portfolio` default → public URL: local `/uploads/...` or the Supabase public bucket; `id` → private storage, never served directly). Images only (jpeg/png/webp/gif), `MAX_UPLOAD_MB` limit. Returns `{ url }`.

### Admin (`/api/admin`)

Back-office endpoints used by the separate admin app (`../admin`). `POST /login` is public; everything else requires an **admin token** (`Authorization: Bearer <token>`, 12 hours, `{ typ: "admin", sub: email }`). Admin tokens are rejected by customer/worker endpoints and user tokens are rejected here. There is a single env-based admin account (`ADMIN_EMAIL` / `ADMIN_PASSWORD`) — no admin signup and no admin table.

- `POST /login` `{ email, password }` → `{ token, email, expiresInSeconds }` (`401 INVALID_CREDENTIALS` on a wrong email or password)
- `GET /me` → `{ email }`
- `GET /stats` → `{ users: { total, customers, workers }, workers: { total, unverified, pending, verified, rejected, suspended }, bookings: { total, active, byStatus }, money: { collected, commission, payouts, paidCount, pendingCount }, pendingVerifications, openDisputes }`
- `GET /verifications?status=PENDING|VERIFIED|REJECTED|ALL` (default `PENDING`) → `{ verifications }` — pending first, newest first, max 200. `hasDocument` is true only while the verification is PENDING.
- `GET /verifications/:id/document` → the uploaded ID image (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`). Admin-only; documents are never publicly served.
- `POST /verifications/:id/approve` → marks the worker VERIFIED (worker goes live in search) and deletes the ID document. `409 INVALID_STATE` if already decided.
- `POST /verifications/:id/reject` `{ note }` → REJECTED with a 3–300 character reason shown to the worker (who can resubmit); deletes the ID document.
- `GET /disputes?status=open|resolved|all` (default `open`) → `{ disputes }`
- `POST /disputes/:id/resolve` `{ outcome: "CUSTOMER"|"WORKER"|"DISMISSED", note? }` → booking.
  - `CUSTOMER` → booking `CANCELLED` (`cancelReason: "Cancelled after dispute review"`). Refunds are handled manually in v1.
  - `WORKER` / `DISMISSED` → booking restored to its status before the dispute (or `ACCEPTED` if that isn't a restorable state).
  - Outcome, note, and `resolvedAt` are recorded on the booking. `409` if the dispute was already resolved.
- `GET /workers?status=ALL|UNVERIFIED|PENDING|VERIFIED|REJECTED&q=` → `{ workers }`
- `PATCH /workers/:id` `{ available?, suspended? }` → worker. Suspended workers are hidden from search and public profiles and cannot be booked; they can still use their own account.
- `GET /bookings?status=ALL|<BookingStatus>&q=` → `{ bookings }` (max 500); `GET /bookings/:id` → one booking with commission and payout.
- `GET /payments?status=all|pending|paid|failed|abandoned` → `{ payments, totals: { collected, commission, payouts } }`. `totals` always cover all paid payments, regardless of the filter.

## Providers

Swappable via env — each lives in `src/providers/`:
- **Email**: `ConsoleEmailProvider` (dev), `BrevoEmailProvider` (production, Brevo transactional email API)
- **ID verification**: `ManualReviewProvider` (pending admin review), `InstantCheckProvider` (format check)
- **Payments**: `PaymentGateway` wraps the enabled `PaymentProvider`s (one per name in `PAYMENT_PROVIDER`) and routes checkout init/verify to the chosen provider, verifies webhooks against each enabled provider, and keeps one payout subaccount per provider: `MockPaymentProvider` (dev), `PaystackPaymentProvider` (Paystack v1 API), `FlutterwavePaymentProvider` (Flutterwave v3 API) — all implement checkout init/verify/webhook plus payouts: bank list, account-name resolve, subaccount create/update
- **Storage**: `LocalStorage` (dev disk) or `SupabaseStorage` (Supabase Storage REST API; public + private buckets)
- **Database**: SQLite via `node:sqlite` (dev / default) or PostgreSQL via `pg` (when `DATABASE_URL` is set)

## Privacy notes (NDPA 2023 / GAID 2025)

- Verification stores the **result** only; the raw ID number is never written to disk, logs, or the database (the smoke tests check the SQLite files and the PostgreSQL rows for it).
- ID document photos are uploaded with `purpose=id`, stored outside the publicly served directory, and deleted as soon as a decision is recorded (instant verification, demo approve, or admin approval/rejection). Until then they can only be viewed by an authenticated admin through `GET /api/admin/verifications/:id/document`.
- A worker only sees a customer's address, phone and job pin (`lat`/`lng`) after accepting the booking.
- Locations are only the worker's service area; there is no background or live tracking.
- Card details are handled entirely by the payment provider (Paystack or Flutterwave); the server never sees them.
- Bank details (bank, account number, account name, subaccount codes) are stored for payouts and returned only to the worker who owns them — always with the account number masked (`••••••6789`). Public worker profiles and search results never include them, and the smoke tests assert that. Secrets (`PAYSTACK_SECRET_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_SECRET_HASH`) stay in env vars, never in the database or the repo.

## Demo data

First start seeds 24 verified workers across trades (including hairdresser, barber and Others) and Nigerian cities (Lagos, Abuja, Port Harcourt, Ibadan, Kano, Calabar, Enugu), one customer (Adaeze Obi `ada@hustla.test`, `0802 222 0001`), two worker logins (Emeka Okafor `emeka@hustla.test`, `0803 111 0001`; Aisha Bello `aisha@hustla.test`, `0803 111 0003`), a handful of bookings in different states, and historical reviews. In dev any email logs in with code `123456`.

## Layout

```
src/
  app.ts, server.ts, context.ts, config.ts
  db/        adapter.ts (async Db interface), sqlite.ts, postgres.ts, schema.ts (SQLite DDL), connection.ts, seed.ts
  domain/    types, areas, trades, money, format, subaccounts (per-provider subaccount map)
  lib/       errors, jwt, db helpers, request, time
  middleware/auth.ts  requireAuth (user), requireAdmin (admin JWT)
  routes/    auth, workers, bookings, payments, uploads, waitlist, admin
  services/  views (API shapes), access (authz helpers)
  providers/ email, id-verification, payments, storage
  scripts/   smoke.ts, smoke-pg.ts, setup.ts, reset-db.ts
db/schema.sql  PostgreSQL 15+ DDL (applied automatically when DATABASE_URL is set; additive columns like bookings.lat/lng use idempotent ALTER TABLE ... IF NOT EXISTS, and SQLite adds them via ADDED_COLUMNS in src/db/connection.ts)
```

## Production checklist

- Set `NODE_ENV=production`, a 32+ char `JWT_SECRET`, and real `ADMIN_EMAIL` / `ADMIN_PASSWORD` (≥ 8 characters) — the server refuses to start otherwise.
- Set `ALLOW_DEMO_APPROVE=false` so workers cannot approve themselves; ID checks then go through the admin verification queue (`ID_VERIFY_PROVIDER=manual`).
- Set `ADMIN_URL` (and `FRONTEND_URL`) to your deployed origins so CORS allows the admin app.
- Database (Supabase free tier): create a project, copy the connection string (URI) into `DATABASE_URL` (use the **Session pooler** URI if your host is IPv4-only), and run `pnpm db:setup` once (or just start the API — it applies the idempotent schema on boot).
- Storage (Supabase free tier): create a Storage-enabled project, set `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`, then run `pnpm db:setup` to create the public/private buckets (or let the first API start do it).
- Hosting on Vercel (free tier): create a project from the repo with **Root Directory `backend`**. `vercel.json` builds with `pnpm build`, routes every request to `api/index.js` (the Express app booted once per warm instance), and bundles `db/schema.sql` so the schema apply still runs on boot. Keep the framework preset at **Other** (`"framework": null` in `vercel.json`): Vercel otherwise auto-detects the `express` dependency as its Express framework and compiles `src/*.ts` with its own TypeScript host, which breaks on pnpm's symlinked `@types/node`. `public/robots.txt` exists only so Vercel's static build has an output directory to collect; every request is still rewritten to the function by `vercel.json`, and the `Disallow: /` keeps crawlers off the API host. Serverless means read-only files, so `STORAGE_PROVIDER=supabase` is required; request bodies are capped at 4.5 MB, so keep `MAX_UPLOAD_MB` ≤ 3; and cold starts add a second or two to the first request after idle.
- Email login codes (Brevo free tier): create a Brevo account, verify your sender address under *Senders, Domains & Dedicated IPs*, create an API key under *SMTP & API → API keys*, then set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM` (the verified sender) and optionally `EMAIL_FROM_NAME`. Free plan: 300 emails/day. Without it, `EMAIL_PROVIDER=console` only logs codes to the server output (fine for dev, not production).
- Keep every secret in `backend/.env` locally and in your host's env-var dashboard in production. Only `.env.example` placeholders belong in git; never put the service_role key or payment/Brevo secrets in `NEXT_PUBLIC_*` variables.
- Payments (Paystack): set `PAYMENT_PROVIDER=paystack` and `PAYSTACK_SECRET_KEY`, then in the Paystack dashboard set the Webhook URL to `https://<api-host>/api/payments/webhook` (test mode and live mode each have their own webhook setting and keys). The callback return URL comes from `FRONTEND_URL`, so set that to your deployed app origin. Automatic payouts need a Paystack business account with subaccounts/splits enabled; subaccounts belong to the key (and business) that created them, so after switching to different Paystack keys payments to workers with old subaccounts fall back to unsplit charges (customer still pays; settle those payouts manually) until each worker re-saves their payout account, which recreates the subaccount.
- Payments (Flutterwave, standalone or alongside Paystack): set `FLUTTERWAVE_SECRET_KEY` (dashboard → Settings → API keys; the v3 secret key starts with `FLWSECK-`) and `FLUTTERWAVE_SECRET_HASH` (any long random string you choose), then pick `PAYMENT_PROVIDER=flutterwave` (Flutterwave only) or `PAYMENT_PROVIDER=paystack,flutterwave` (customers choose between both in a checkout popup). In the Flutterwave dashboard set the Webhook URL to `https://<api-host>/api/payments/webhook` and paste the same secret string as the **Secret hash** (Settings → Webhooks); Flutterwave signs nothing — it sends that hash in the `verif-hash` header, and the API rejects webhooks without a matching hash. Leave the webhook "Secret hash" empty and every Flutterwave webhook is rejected. Test and live modes have separate keys and webhook settings. The redirect/callback URL comes from `FRONTEND_URL` (`<FRONTEND_URL>/payments/callback?tx_ref=…`). Automatic payouts use Flutterwave subaccounts: saving a payout account creates one with a 10% default split (overridden per charge by a flat `transaction_charge` equal to the Hustla commission, so the worker's subaccount receives the payout and the main account keeps exactly 10%). Flutterwave subaccounts cannot move to another bank (changing banks creates a new subaccount; the old one can be deleted from the dashboard), and like Paystack they belong to the key that created them — after switching keys, stale subaccounts make `/initiate` retry unsplit (customer still pays; settle those payouts manually) until each worker re-saves their payout account. With both providers enabled, set the webhook URL in **both** dashboards (same API URL; Paystack needs no secret hash) and ask workers to re-save their payout account once so a subaccount exists at both providers; until then a worker is split on the provider they already have and settled manually for the other.
