# Hustla API (backend)

Standalone Node + TypeScript + Express server for the Hustla marketplace. It is completely separate from the customer/worker app (`../frontend`) and the admin app (`../admin`); the frontend talks to it only over HTTP.

For local development it persists to SQLite (`node:sqlite`, zero setup). `db/schema.sql` holds the PostgreSQL + PostGIS equivalent for a managed database (e.g. Supabase).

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
| `pnpm smoke` | Full HTTP contract test on a throwaway DB + upload dir (31 checks) |
| `pnpm db:reset` | Delete the local database and uploaded files; next start re-seeds |

Copy `.env.example` to `.env` to override defaults. Everything works out of the box in dev.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` enables strict guards |
| `PORT` | `4000` | |
| `DATABASE_PATH` | `./data/hustla.db` | SQLite file |
| `JWT_SECRET` | dev placeholder | Must be ≥ 32 chars in production |
| `FRONTEND_URL` | `http://localhost:3000` | Allowed CORS origin + payment callback base |
| `ADMIN_URL` | `http://localhost:3001` | Where the admin app runs; added to the allowed CORS origins |
| `ADMIN_EMAIL` | `admin@hustla.ng` (dev only) | Back-office login email. Required in production |
| `ADMIN_PASSWORD` | `hustla-admin` (dev only) | Back-office login password, at least 8 characters. Required in production |
| `PUBLIC_URL` | `http://localhost:4000` | Base for uploaded image URLs |
| `CORS_ORIGINS` | – | Extra comma-separated origins |
| `SMS_PROVIDER` | `console` | `console` (logs to stdout) or `termii` |
| `OTP_DEV_CODE` | `123456` (dev only) | Fixed code accepted for any phone; forbidden in production |
| `OTP_EXPIRES_SECONDS` | `300` | |
| `OTP_RESEND_COOLDOWN_SECONDS` | `30` | |
| `OTP_MAX_ATTEMPTS` | `5` | |
| `TERMII_API_KEY` / `TERMII_SENDER_ID` / `TERMII_BASE_URL` | – / `Hustla` / `https://api.ng.termii.com` | Required when `SMS_PROVIDER=termii` |
| `ID_VERIFY_PROVIDER` | `manual` | `manual` → PENDING for admin review; `auto` → instant regex check of the ID format |
| `ALLOW_DEMO_APPROVE` | `true` in dev | Enables `POST /api/workers/me/demo-approve` for demos; default off in production |
| `PAYMENT_PROVIDER` | `mock` | `mock` (hosted mock checkout page in the app) or `paystack` |
| `PAYSTACK_SECRET_KEY` | – | Required when `PAYMENT_PROVIDER=paystack` |
| `UPLOAD_DIR` | `./data/uploads` | Public images; ID documents go to a sibling `private-uploads/` that is never served |
| `MAX_UPLOAD_MB` | `3` | |

## API

All responses are JSON. Errors look like `{ "error": { "code": "INVALID_STATE", "message": "..." } }`. Auth is `Authorization: Bearer <token>`.

### Health
- `GET /api/health` → `{ ok, service, time, providers: { sms, idVerification, payments }, demoApprove }`

### Waitlist
- `POST /api/waitlist` `{ name, phone, role?, area?, tradeId? }` → `{ ok: true, position }` (idempotent per phone)

### Auth (`/api/auth`)
- `POST /otp/request` `{ phone }` → `{ sent, devCode?, expiresInSeconds }`
- `POST /otp/verify` `{ phone, code }` → `{ status: "AUTHENTICATED", token, user }` or `{ status: "NEEDS_PROFILE", signupToken }`
- `POST /signup/complete` `{ signupToken, name, role }` → `{ token, user }` (workers also get an empty worker shell)
- `GET /me` → `{ user, workerProfile }`
- `PATCH /api/me` `{ name }` → updated user

### Workers (`/api/workers`)
- `GET /search?tradeId=&area=` or `?tradeId=&lat=&lng=` → `{ workers: WorkerSummary[], center }` — Verified + onboarded only, sorted by `sort=nearest|rating|available`
- `GET /me` → worker profile + stats (worker token)
- `PUT /me` → save onboarding (trade, bio, area, rateFrom, portfolio, photoUrl)
- `PATCH /me/availability` `{ available }`
- `POST /me/verification` `{ idType, idNumber, documentUrl }` → result only is stored; raw ID number is never persisted
- `POST /me/demo-approve` → marks pending verification Verified (only when `ALLOW_DEMO_APPROVE`)
- `GET /:id` → public worker profile with reviews (Verified only)

### Bookings (`/api/bookings`, auth required)
- `POST /` `{ workerId, description, address, date, time, budget?, area? }` → 201 booking
- `GET /` → the viewer's bookings, newest first
- `GET /:id`
- `POST /:id/accept` `{ price }` (worker) → reveals address + customer phone to the worker
- `POST /:id/decline` `{ reason? }` (worker)
- `POST /:id/start` / `POST /:id/complete` (worker)
- `POST /:id/cancel` `{ reason? }` (customer, while requested or accepted)
- `POST /:id/dispute` `{ reason }` (either participant, after accept)
- `POST /:id/rate` `{ rating 1-5, comment? }` (either participant, after payment, once per side)

Status flow: `REQUESTED → ACCEPTED → IN_PROGRESS → COMPLETED → PAID → RATED`, with `DECLINED`, `CANCELLED`, `DISPUTED` as terminal branches.

### Payments (`/api/payments`, auth required)
- `POST /initiate` `{ bookingId }` (customer, booking must be COMPLETED) → `{ authorizationUrl, reference, mock }`. Commission is 10%: `amount = price`, `commission = round(price * 0.1)`, `payout = price - commission`.
- `POST /verify` `{ reference }` (customer) → marks the payment + booking PAID and returns the booking.

`mock` provider returns `authorizationUrl: "/pay/<reference>"` with `mock: true`; the frontend's existing `/pay/[reference]` page calls `verify`. `paystack` provider initialises a real Paystack transaction (NGN, kobo) and verifies it server-side; card data never reaches this server.

### Uploads
- `POST /api/uploads` (auth) — multipart `file` + `purpose` (`portfolio` default → public `/uploads/...`; `id` → private dir, never served). Images only (jpeg/png/webp/gif), `MAX_UPLOAD_MB` limit. Returns `{ url }`.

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
- **SMS**: `ConsoleSmsProvider` (dev), `TermiiSmsProvider` (production)
- **ID verification**: `ManualReviewProvider` (pending admin review), `InstantCheckProvider` (format check)
- **Payments**: `MockPaymentProvider` (dev), `PaystackPaymentProvider` (production)
- **Storage**: `LocalStorage` — public uploads dir + private ID dir

## Privacy notes (NDPA 2023 / GAID 2025)

- Verification stores the **result** only; the raw ID number is never written to disk, logs, or the database (the smoke test scans the SQLite file for it).
- ID document photos are uploaded with `purpose=id`, stored outside the publicly served directory, and deleted as soon as a decision is recorded (instant verification, demo approve, or admin approval/rejection). Until then they can only be viewed by an authenticated admin through `GET /api/admin/verifications/:id/document`.
- A worker only sees a customer's address and phone after accepting the booking.
- Locations are only the worker's service area; there is no background or live tracking.
- Card details are handled entirely by Paystack; the server never sees them.

## Demo data

First start seeds 17 verified workers across trades/areas, one customer (Adaeze Obi `0802 222 0001`), two worker logins (Emeka Okafor `0803 111 0001`, Aisha Bello `0803 111 0003`), a handful of bookings in different states, and historical reviews. In dev any phone logs in with OTP `123456`.

## Layout

```
src/
  app.ts, server.ts, context.ts, config.ts
  db/        schema.ts (SQLite), connection.ts, seed.ts
  domain/    types, areas, trades, money, format
  lib/       errors, jwt, db helpers, request, time
  middleware/auth.ts  requireAuth (user), requireAdmin (admin JWT)
  routes/    auth, workers, bookings, payments, uploads, waitlist, admin
  services/  views (API shapes), access (authz helpers)
  providers/ sms, id-verification, payments, storage
  scripts/   smoke.ts, reset-db.ts
db/schema.sql  production PostgreSQL + PostGIS DDL
```

## Production checklist

- Set `NODE_ENV=production`, a 32+ char `JWT_SECRET`, and real `ADMIN_EMAIL` / `ADMIN_PASSWORD` (≥ 8 characters) — the server refuses to start otherwise.
- Set `ALLOW_DEMO_APPROVE=false` so workers cannot approve themselves; ID checks then go through the admin verification queue (`ID_VERIFY_PROVIDER=manual`).
- Set `ADMIN_URL` (and `FRONTEND_URL`) to your deployed origins so CORS allows the admin app.
