# Hustla — System Design & Architecture

> **What this document is.** A complete, implementation-accurate description of how Hustla works: the
> products, the deployment topology, the data model, every business process end to end, and how the
> security layer fits around all of it. It is written for three audiences at once — engineers who
> will change the code, operators who run the live system, and partners/investors who need to see
> that the platform is engineered like a real company. Every diagram and statement below maps to
> code in this repository; nothing here is aspirational unless it is explicitly marked
> **Roadmap / not in v1**.
>
> **Companion document:** [SECURITY.md](SECURITY.md) goes deeper on the threat model, every
> security control, secret management, compliance (NDPA/GAID), and incident-response runbooks.

---

## Table of contents

1. [Product in one page](#1-product-in-one-page)
2. [Architecture at a glance](#2-architecture-at-a-glance)
3. [Repositories and responsibilities](#3-repositories-and-responsibilities)
4. [Deployment topology](#4-deployment-topology)
5. [Runtime request lifecycle](#5-runtime-request-lifecycle)
6. [Domain model and data dictionary](#6-domain-model-and-data-dictionary)
7. [Process catalogue](#7-process-catalogue)
   - 7.1 [Email OTP login and signup](#71-email-otp-login-and-signup)
   - 7.2 [Worker onboarding](#72-worker-onboarding)
   - 7.3 [Uploads pipeline](#73-uploads-pipeline)
   - 7.4 [ID verification and admin review](#74-id-verification-and-admin-review)
   - 7.5 [Search and discovery](#75-search-and-discovery)
   - 7.6 [Booking lifecycle](#76-booking-lifecycle)
   - 7.7 [Payment initiation with split payouts](#77-payment-initiation-with-split-payouts)
   - 7.8 [Payment confirmation — webhook and callback](#78-payment-confirmation--webhook-and-callback)
   - 7.9 [Payout account and provider subaccounts](#79-payout-account-and-provider-subaccounts)
   - 7.10 [Disputes](#710-disputes)
   - 7.11 [Two-sided ratings](#711-two-sided-ratings)
   - 7.12 [Admin back-office](#712-admin-back-office)
   - 7.13 [Freshness, mock mode and offline behaviour](#713-freshness-mock-mode-and-offline-behaviour)
8. [API surface reference](#8-api-surface-reference)
9. [Security layer (summary)](#9-security-layer-summary)
10. [Configuration and environment](#10-configuration-and-environment)
11. [Non-functional design, free-tier economics and scaling path](#11-non-functional-design-free-tier-economics-and-scaling-path)
12. [Failure modes and operational runbooks](#12-failure-modes-and-operational-runbooks)

---

## 1. Product in one page

**Hustla is a mobile-first marketplace where customers in Nigeria find verified skilled workers,
book them, pay on completion, and rate the job — with automatic 90/10 payout splitting.**

- **Who it serves.** Customers who need a plumber, electrician, tailor, mechanic, cleaner, AC
  technician, generator repairer, carpenter, painter, tiler, hairdresser, barber or general
  handyman — and workers who want steady, verified, paid work with money landing directly in their
  bank account.
- **The promise to customers.** Every worker in search has passed ID verification and been
  approved by a human reviewer. Prices are agreed before work starts. The customer pays only after
  the worker marks the job complete, through a hosted checkout they already trust (Paystack or
  Flutterwave), and card details never touch Hustla servers.
- **The promise to workers.** Payment goes straight to their bank account the moment they mark a
  job complete — no chasing transfers. Hustla takes a flat 10 % commission, the worker keeps 90 %.
  Workers without a payout account set up are settled manually by the admin team instead.
- **How it makes money.** `commission = round(price × 10 %)`, `payout = price − commission` on
  every paid booking, split at charge time through provider subaccounts so the platform never
  commingles worker funds.
- **Trust and safety.** Human-reviewed ID verification before a worker can be found or booked;
  two-sided ratings only after payment; disputes resolvable by a back-office with refund/restore
  outcomes; the ability to suspend a worker instantly (hiding them from search and booking).

**Not in v1 (explicit roadmap):** in-app chat, native apps, live GPS tracking, formal escrow,
automated refunds (disputes favouring the customer are settled manually in the admin back-office).
See [§11.6](#116-scaling-path) for what changes when these arrive.

---

## 2. Architecture at a glance

Hustla is a **three-application system that communicates only over HTTPS + JSON**. There is no
shared database connection between apps, no shared session, no server-rendered coupling: the
customer/worker PWA and the admin back-office are independent Next.js projects that talk to one
Express API.

![Architecture at a glance: client apps, the Express API, managed data plane and external services](diagrams/architecture-01-overview.svg)

**Design principles that show up everywhere in the code:**

| Principle | How it is implemented |
| --- | --- |
| **One API, many apps** | `frontend/` and `admin/` contain zero business rules; everything is enforced server-side. A worker can't mark a booking complete from a modified client because the API checks role, participation and state. |
| **Provider adapters, not vendor lock-in** | Email (console/Brevo), ID verification (manual/auto), payment (mock/Paystack/Flutterwave), storage (local/Supabase) and database (SQLite/PostgreSQL) are swappable modules behind interfaces. Switching providers is a config change, not a rewrite. |
| **Trust is server-side** | Client input is validated for shape only; ownership (`participantBooking`), role (`requireAuth`, `requireWorker`, `requireAdmin`) and financial amounts (recomputed and verified against the provider) are decided by the API. |
| **The webhook is the source of truth for money** | A payment becomes `paid` only when the provider's signed webhook or an authenticated server-to-server `/verify` confirms the exact amount and currency. |
| **Data minimisation by design** | Raw ID numbers are never stored; ID photos are deleted on decision; bank details never appear in public profiles; card data never reaches Hustla. |
| **Free-tier-first** | Every dependency has a free or self-hosted tier: Vercel, Supabase (Postgres + Storage), Brevo (300 emails/day), provider sandboxes/live keys, OSM/OSRM for maps. |

---

## 3. Repositories and responsibilities

| App | Folder | Local port | Live URL | Stack | Responsibility |
| --- | --- | --- | --- | --- | --- |
| Customer + worker PWA | [`frontend/`](../frontend) | 3000 | `hustla-app.vercel.app` | Next.js (App Router), React, Tailwind, Leaflet, PWA manifest | Everything a customer or worker sees: login, search, map, booking, payment, payout setup, verification, account. Talks to the API via `NEXT_PUBLIC_API_URL`. |
| API server | [`backend/`](../backend) | 4000 | `backend-13g4-iota.vercel.app` | Node ≥ 22, TypeScript, Express 5, `jsonwebtoken`, `multer`, `pg` | The only component with business logic, secrets and database access. |
| Admin back-office | [`admin/`](../admin) | 3001 | `hustla-admin-six.vercel.app` | Next.js (App Router), React, Tailwind, `lucide-react` | Operator console: overview metrics, ID review queue, disputes, workers, bookings, payments ledger. Talks only to `/api/admin/*`. |

### 3.1 Backend module map

```text
backend/src/
├─ app.ts                 Express app: middleware order, router mounting, error handler
├─ server.ts              Local dev/prod HTTP server (node dist/server.js)
├─ config.ts              Env parsing + production safety guards (refuses unsafe boots)
├─ context.ts             AppContext: config + db + email + idVerification + payments + storage
├─ middleware/auth.ts     requireAuth (user JWT) · requireAdmin (admin JWT) · authed()
├─ lib/
│  ├─ jwt.ts              sign/verify auth, signup and admin tokens (HS256, typed)
│  ├─ errors.ts           ApiError + fail(message, code, status)
│  ├─ request.ts          bodyOf / str / queryStr — defensive parsing of untrusted input
│  ├─ rate-limit.ts       in-memory per-IP sliding-window limiter
│  ├─ db.ts               nextSeq() — collision-free sequential ids from counters table
│  └─ time.ts             nowIso()
├─ domain/                pure business rules, no I/O
│  ├─ money.ts            COMMISSION_PERCENT = 10 · commissionFor() · payoutFor()
│  ├─ trades.ts           13 trades, labels, tile colours
│  ├─ areas.ts            Nigeria-wide city/state lookup + nearest-area resolution
│  ├─ subaccounts.ts      parseWorkerSubaccounts() — per-provider subaccount map
│  ├─ format.ts           email/phone normalisation + validation, todayIso
│  └─ types.ts            shared row/view TypeScript types
├─ providers/             swappable adapters (one file per capability)
│  ├─ email.ts            ConsoleEmailProvider · BrevoEmailProvider · otpEmail()
│  ├─ id-verification.ts  ManualReviewProvider (PENDING) · InstantCheckProvider (VERIFIED)
│  ├─ payments.ts         PaymentGateway (multi-provider) · Mock · Paystack · Flutterwave
│  └─ storage.ts          LocalStorage · SupabaseStorage · detectImageType() magic bytes
├─ services/
│  ├─ access.ts           workerOf / getWorker / requireWorker / participantBooking
│  └─ views.ts            toSummary · toWorkerProfile · toWorkerMe · toBookingView · payoutAccountOf
├─ routes/
│  ├─ auth.ts             /api/auth + /api/me
│  ├─ workers.ts          /api/workers (search, profile, onboarding, payout, verification)
│  ├─ bookings.ts         /api/bookings (full lifecycle)
│  ├─ payments.ts         /api/payments (webhook, providers, initiate, verify)
│  ├─ uploads.ts          /api/uploads (image sniffing, public vs private)
│  ├─ waitlist.ts         /api/waitlist
│  └─ admin.ts            /api/admin (login + all back-office endpoints)
├─ db/
│  ├─ adapter.ts          Db interface; sqlite.ts and postgres.ts implementations
│  ├─ connection.ts       chooses dialect from DATABASE_URL, applies schema, seeds if empty
│  ├─ schema.ts + ../db/schema.sql   idempotent DDL for both dialects
│  └─ seed.ts             24 demo workers, reviews, sample bookings/payments (first boot only)
├─ scripts/               setup.ts · reset-db.ts · smoke.ts (48 checks) · smoke-pg.ts (PGlite)
└─ api/index.js           Vercel entry: lazy-boots the Express app once per warm instance
```

### 3.2 Frontend map (customer + worker PWA)

```text
frontend/src/
├─ app/
│  ├─ page.tsx                     Landing (public)
│  ├─ login/page.tsx               Email + OTP, Log in / Sign up toggle, role picker
│  ├─ (app)/                       Authenticated shell (bottom tabs mobile / sidebar xl+)
│  │  ├─ search/page.tsx           Trade + area/GPS picker, remembered last location
│  │  ├─ search/results/page.tsx   Ranked list + map, filters (nearest/rating/available)
│  │  ├─ workers/[id]/page.tsx     Public worker profile + reviews + Book CTA
│  │  ├─ book/[workerId]/page.tsx  Booking form: description, address, date/time, budget, optional pin
│  │  ├─ bookings/page.tsx         Role-aware list (customer's jobs / worker's jobs)
│  │  ├─ bookings/[id]/page.tsx    Lifecycle actions, job map + in-app directions, Pay popup, rate, dispute
│  │  ├─ worker/page.tsx           Worker dashboard (stats, requests, availability)
│  │  ├─ worker/onboarding/page.tsx Trade, bio, area, rate, portfolio photos, profile photo
│  │  ├─ worker/profile/page.tsx   Profile edit + payout bank account card
│  │  └─ account/page.tsx          Name, role, logout
│  ├─ pay/[reference]/page.tsx     Mock-mode checkout page
│  ├─ payments/callback/page.tsx   Provider return page → POST /api/payments/verify
│  └─ privacy/page.tsx             NDPA/GAID privacy notice
├─ components/
│  ├─ providers/auth-provider.tsx  Token lifecycle (localStorage), session bootstrap via /auth/me
│  ├─ map/*                        Leaflet map, job pin picker, worker markers
│  ├─ worker/payout-card.tsx       Payout account form + status badge (Auto payout on / Setting up)
│  └─ ui/*                         Design-system primitives
└─ lib/
   ├─ api.ts                       Typed fetch client (live) with Bearer injection + error mapping
   ├─ mock/db.ts, mock/*           In-browser store for NEXT_PUBLIC_API_MODE=mock (same contract)
   ├─ use-auto-refresh.ts          Poll every 10 s while visible (+ on focus/visibilitychange)
   └─ areas.ts, trades.ts, format.ts, image.ts, types.ts
```

### 3.3 Admin map

```text
admin/src/
├─ app/
│  ├─ login/page.tsx               Email + password (constant-time check server-side)
│  └─ (panel)/
│     ├─ page.tsx                  Overview: users, workers, bookings, money, queues
│     ├─ verifications/page.tsx    Pending/decided queue + private document viewer + approve/reject
│     ├─ disputes/page.tsx         Open/resolved disputes + outcome + note
│     ├─ workers/page.tsx          Status filters, search, availability toggle, suspend/unsuspend
│     ├─ bookings/page.tsx         Status filter, search, booking detail with timeline + money split
│     └─ payments/page.tsx         Ledger with reference, amounts, commission, payout, status, totals
├─ components/providers/admin-auth-provider.tsx   Token lifecycle (own localStorage key)
└─ lib/api.ts                      Admin fetch client; 401 → emits unauthorized event → logout
```

---

## 4. Deployment topology

### 4.1 Production layout

![Production deployment layout across Vercel and Supabase](diagrams/architecture-02-production-layout.svg)

- **Git flow.** Pushing to `main` auto-deploys all three projects; each delivery is tagged
  (`v0.1.0 … v0.12.0`) and the tag + commit are the release record. Vercel env changes require a
  redeploy to take effect.
- **API entry.** `backend/vercel.json` pins `framework: null`, builds with `pnpm build` (tsc →
  `dist/`), bundles `db/schema.sql`, sets `maxDuration: 30`, and rewrites every path to
  `api/index.js`. `api/index.js` lazily creates the Express app once per warm instance, applying
  the idempotent schema on boot (and seeding demo data only when the `users` table is empty).
- **Why one function per project.** The whole API fits in one serverless function; a single
  instance keeps one Postgres pool, one cached bank list and one rate-limiter map. Cold starts are
  mitigated by the seed/schema checks being cheap and idempotent.
- **Serverless constraints handled.** Read-only filesystem ⇒ `STORAGE_PROVIDER=supabase` in prod;
  4.5 MB request-body cap ⇒ `MAX_UPLOAD_MB=3`; Supabase Storage buckets enforce a 5 MB file
  limit and allowed MIME types; use Supabase's **pooler** URI for `DATABASE_URL`.

### 4.2 External dependency matrix

| External service | Used for | Auth mechanism | Free-tier envelope | Failure behaviour |
| --- | --- | --- | --- | --- |
| **Supabase Postgres** | All persistent state | Connection URI (pooler) | 500 MB, shared | Boot fails fast if unreachable; requests return 500 JSON. |
| **Supabase Storage** | Public images (`hustla-public`), private ID docs (`hustla-private`) | Service-role key (server-only) | 1 GB | Upload returns `UPLOAD_FAILED`; private reads return 404 → admin sees "no longer available". |
| **Brevo** | OTP emails | `api-key` header | 300 emails/day | OTP request returns `502 EMAIL_FAILED`; no code stored, user can retry. |
| **Paystack** | Checkout + verify + subaccounts + banks | `Authorization: Bearer sk_…` server-side only | Per-transaction fees | Initiate/verify return `502 PAYMENT_PROVIDER_ERROR`; split init falls back to unsplit. |
| **Flutterwave** | Checkout (v3 hosted) + verify + subaccounts + banks | `Authorization: Bearer FLWSECK-…` server-side only | Per-transaction fees | Same as Paystack; subaccount create/update errors are logged with HTTP status + provider message. |
| **OpenStreetMap / OSRM** | Map tiles + in-app driving route | None (public) | Usage policy (light traffic) | Map degrades gracefully; nothing breaks in the API. |
| **Vercel** | Hosting + runtime logs | Dashboard | Hobby | — |

---

## 5. Runtime request lifecycle

Every request to the API — web, admin, webhook or health check — passes through the same
middleware pipeline in [`backend/src/app.ts`](../backend/src/app.ts):

![Runtime request lifecycle: the middleware pipeline every API request passes through](diagrams/architecture-03-request-lifecycle.svg)

**Error envelope.** Every failure is `{ "error": { "code": "MACHINE_CODE", "message": "human text" } }`.
Internal errors log `[error] METHOD url <stack>` server-side and return a generic message — stack
traces, SQL and provider payloads never reach clients. Provider failures are logged with only the
HTTP status and provider message (never keys or full bodies).

**IDs.** All entity ids are sequential from the `counters` table via `nextSeq()` inside a
transaction (`u_2045`, `wk_2045`, `b_2045`, `HST-2045`, `PAY-2045`, `rev_2045`), so they are
human-readable in support conversations and collision-free under concurrency.

---

## 6. Domain model and data dictionary

### 6.1 Entity-relationship diagram

![Entity-relationship diagram of the database schema](diagrams/architecture-04-er-diagram.svg)

### 6.2 Table-by-table notes

| Table | Purpose | Key invariants enforced in code |
| --- | --- | --- |
| `counters` | Single `seq` counter for human-readable ids | Incremented inside the transaction that creates the row. |
| `users` | Identity: name, email (unique, normalised), phone (unique), role | Role is immutable after signup; phone uniqueness returns `409 PHONE_IN_USE`. |
| `workers` | Worker profile, location, verification state, payout details, provider subaccounts | Public search/profile only exposes `VERIFIED ∧ onboarding_complete ∧ ¬suspended`. Bank details never leave `toWorkerMe` — the owner-only view, with the account number masked. `subaccounts` is a JSON map so one worker can be split-enabled on Paystack, Flutterwave or both. |
| `verifications` | Audit trail of ID submissions | Only one PENDING row per worker (old pending rows are deleted and their docs cleaned on resubmission); `document_ref` is nulled and the file deleted on any final decision. Raw ID number is never written. |
| `bookings` | Job lifecycle + dispute history | Notably wide to keep every transition timestamped and auditable. `status_before_dispute` makes dispute restoration exact. `payment_reference` links to the settled payment. |
| `reviews` | Two-sided ratings | Unique per `(booking_id, direction)`; only allowed once `paid_at` is set and status is `PAID`/`RATED`. |
| `payments` | One row per checkout attempt | New initiate retires an old `pending` row as `abandoned` (providers' references are single-use). Only one row usually reaches `paid` per booking. `commission`/`payout` are computed once at creation. |
| `waitlist` | Pre-launch lead capture | Idempotent per normalised phone. |
| `email_otp_codes` | Live OTP challenges | Keyed by email: HMAC hash only, 5-minute expiry, max 5 attempts, 30-second resend cooldown, deleted on success. |

### 6.3 Booking status machine

![Booking status state machine](diagrams/architecture-05-booking-state-machine.svg)

**Who may perform each transition** (enforced by `participantBooking` + role check in
[`backend/src/routes/bookings.ts`](../backend/src/routes/bookings.ts)):

| Transition | Actor | Guard |
| --- | --- | --- |
| create | Customer | Worker must be VERIFIED, onboarded, not suspended; all fields validated |
| accept | Worker (owner) | `status = REQUESTED`; `price ≥ ₦500` → `agreed_price` |
| decline | Worker (owner) | `status = REQUESTED`; optional reason |
| start | Worker (owner) | `status = ACCEPTED` |
| complete | Worker (owner) | `status = IN_PROGRESS` |
| cancel | Customer (owner) | `status ∈ {REQUESTED, ACCEPTED}` |
| dispute | Either participant | `status ∈ {ACCEPTED, IN_PROGRESS, COMPLETED, PAID, RATED}`; reason ≥ 5 chars; stores `status_before_dispute` |
| pay | Customer (owner) | `status = COMPLETED` and `agreed_price` present (via `/payments/initiate`) |
| rate | Either participant | `paid_at` set and `status ∈ {PAID, RATED}`; once per direction |
| resolve dispute | Admin | `status = DISPUTED` and `resolved_at` null |

---

## 7. Process catalogue

Each process below shows the exact request/response path, the modules involved, the invariants
enforced and the failure behaviour. Every HTTP call goes through the pipeline in §5.

### 7.1 Email OTP login and signup

**Goal:** passwordless authentication with one email verification step for both new and returning
users; the same verified email becomes the identity for customers, workers and (later) receipts.

![Email OTP login and signup sequence](diagrams/architecture-06-otp-login.svg)

**Details and invariants**

- **Code storage.** Only `HMAC-SHA256(JWT_SECRET, "<email>:<code>")` is stored. A database leak
  does not expose usable codes; comparison is constant-time.
- **Attempts.** Each wrong code increments `attempts`; at 5 the row is refused with
  `429 TOO_MANY_ATTEMPTS` and a new code must be requested. Success deletes the row (one-time use).
- **Throttling.** Per-email 30-second resend cooldown; per-IP 20 requests / 15 min and 30 verify
  attempts / 15 min (in-memory `RateLimiter`, 429 with `Retry-After`). This protects Brevo's
  300/day quota from abuse.
- **Tokens.** Three typed JWTs, HS256, all signed with `JWT_SECRET` (≥ 32 chars enforced in prod):
  - `typ: "auth"` — 30 days, `sub = user.id`; loaded against `users` on every request so a
    deleted user is instantly unauthorised.
  - `typ: "signup"` — 30 minutes, carries `email`; only valid for `/signup/complete`.
  - `typ: "admin"` — 12 hours, `sub = admin email`; only accepted by `/api/admin/*`.
  Verifiers reject any token with a different `typ` or algorithm, so a signup token cannot access
  user endpoints, and a user token cannot reach the back-office.
- **Dev mode.** Outside production `OTP_DEV_CODE` defaults to `123456` (visible on the verify
  screen); production **refuses to boot** if `OTP_DEV_CODE` is set.
- **Signup atomicity.** Creating the user and the worker placeholder happens in one transaction.
- **Frontend session.** `auth-provider.tsx` stores the auth token in `localStorage`, bootstraps the
  session with `GET /api/auth/me`, and exposes login/logout. Mock mode (`NEXT_PUBLIC_API_MODE=mock`)
  reproduces the same contract in-browser. See SECURITY.md §4.5 for the XSS trade-off and headers.

### 7.2 Worker onboarding

**Goal:** turn a fresh `WORKER` account (placeholder worker row with empty fields, `onboarding_complete = false`) into a presentable profile ready for ID verification.

![Worker onboarding flow](diagrams/architecture-07-worker-onboarding.svg)

- Trade is one of 13 (`plumber, electrician, tailor, mechanic, carpenter, painter, cleaner,
  ac-technician, generator-repair, tiler, hairdresser, barber, other`).
- `area` + `lat/lng` decide where the worker appears in nearby search; `nearestArea()` maps the
  free-text area to coordinates if the client supplies a known area, otherwise the client sends
  coordinates from the area picker.
- Availability can be toggled at any time (`PATCH /api/workers/me/availability`); unavailable
  workers still appear in search but sort below available ones (`sort=available`).
- Portfolio photos and avatar are uploaded through §7.3 (`purpose = portfolio`) and stored as URLs
  (only our own public bucket URLs are recognised; nothing is uploaded server-side from arbitrary URLs).

### 7.3 Uploads pipeline

**Goal:** accept photos for profiles/portfolio and ID documents safely, keeping ID documents private.

![Uploads pipeline: MIME allowlist, magic-byte sniffing, private and public storage](diagrams/architecture-08-uploads-pipeline.svg)

- **Three layers of validation.** Declared MIME allowlist → server-side magic-byte sniffing →
  extension derived from the *detected* type and filename is a random UUID (no path traversal, no
  client filename used). SVG/HTML/JS disguised as an image is rejected.
- **Serving.** Public files are served from Supabase Storage public URL (or `/uploads` locally
  with `maxAge 7d`, `index: false`, `dotfiles: ignore`, and `X-Content-Type-Options: nosniff` on
  every API response). Private files live in a different bucket/directory; there is **no route**
  that serves `/private/*`; the only reader is `GET /api/admin/verifications/:id/document` behind
  an admin token (see §7.4).
- **Cleanup.** ID files are best-effort deleted when a verification reaches a final decision, when
  a worker resubmits, or when demo-approve is used (see §7.4).

### 7.4 ID verification and admin review

**Goal:** every worker who appears in search has had their identity checked — automatically or by a
human — while storing the minimum possible data and deleting the ID photo as soon as a decision
is recorded.

![ID verification and admin review sequence](diagrams/architecture-09-id-verification.svg)

- **Only one live submission per worker.** Resubmitting deletes earlier pending rows and their
  files; the worker's status is overwritten with the new result.
- **Decisions are final-state guarded.** Approve/reject on a non-PENDING row returns
  `409 INVALID_STATE`; the document is unreadable afterwards because `document_ref` is NULL.
- **Worker goes live** in search/public profile only once `verification_status = VERIFIED` *and*
  onboarding is complete *and* not suspended.
- **Demo approve.** `POST /api/workers/me/demo-approve` exists for local development; it is
  enabled only when `ALLOW_DEMO_APPROVE` is true and defaults to **off in production**
  (`config.allowDemoApprove = env ?? !isProduction`). Production must explicitly opt in; the README
  checklist says set `ALLOW_DEMO_APPROVE=false`.
- **ID type allowlist.** `NIN, DRIVERS_LICENSE, PASSPORT, VOTERS_CARD`.
- **What the admin sees.** Worker name, phone, trade, area, ID type, submitted time, and the
  private document thumbnail. The raw ID number is not shown or stored.

### 7.5 Search and discovery

**Goal:** find verified workers near a location, quickly and with zero API keys.

![Search and discovery sequence](diagrams/architecture-10-search-discovery.svg)

- **Nationwide coverage.** `DOMAIN: areas.ts` holds states + major cities; state names resolve to
  their main city (`FCT` → Abuja, `Cross River` → Calabar, etc.).
- **Public projection.** `toSummary` and `toWorkerProfile` never include bank details, account
  numbers, subaccounts, verification documents or the worker's email/phone. Customer phone is
  attached to a booking only when the worker accepts.
- **Exact job pin.** The optional `lat/lng` on a booking is returned to the customer always and to
  the worker only after acceptance; before acceptance the worker's booking view has `lat: null,
  lng: null`.
- **Console auto-refresh.** `useAutoRefresh` polls worker-side endpoints every 10 s while the tab
  is visible (plus on focus/visibility change) so new requests, acceptances and payments appear
  without a manual refresh.

### 7.6 Booking lifecycle

**Goal:** a transparent, state-guarded job flow from request to rating, where each side can only do
what the state machine allows.

![Booking lifecycle sequence](diagrams/architecture-11-booking-lifecycle.svg)

- **Alternate paths:** decline (worker, `REQUESTED`, optional reason), cancel (customer,
  `REQUESTED`/`ACCEPTED`, optional reason), dispute (either participant from
  `ACCEPTED|IN_PROGRESS|COMPLETED|PAID|RATED`; §7.10).
- **Invariant:** every mutating route resolves the booking through `participantBooking(db, user, id)`,
  which returns 404 if the booking doesn't exist and 403 if the caller is neither the customer nor
  the worker, then checks that the caller is the *specific* side allowed (e.g. only the worker can
  accept/start/complete; only the customer can cancel/pay).
- **Ratings only after payment.** `paid_at` must be set; one review per side per booking
  (`ALREADY_RATED` 409 on a second). Customer rating moves `PAID → RATED`; worker rating does not
  consume the customer's chance to rate.
- **Ratings power discovery.** `computeRating` averages `reviews` (customer→worker) for search sort
  and profile display.

### 7.7 Payment initiation with split payouts

**Goal:** let the customer pay a completed job through the provider they choose, and — when the
worker has a payout account at that provider — split 90 % to the worker's bank and 10 % to Hustla
at charge time.

![Payment initiation with 90/10 split payouts](diagrams/architecture-12-payment-initiation.svg)

**Money rules** (`backend/src/domain/money.ts`):

| Field | Formula | Example (₦12,500) |
| --- | --- | --- |
| `amount` | agreed price (naira, integer) | 12,500 |
| `commission` | `round(amount × 10 %)` | 1,250 |
| `payout` | `amount − commission` | 11,250 |
| Provider split charge | Paystack `transaction_charge = commission × 100` kobo; Flutterwave `transaction_charge = commission` naira (flat) | 125,000 kobo / ₦1,250 |

**Provider-specific mechanics**

| | Paystack | Flutterwave (v3) |
| --- | --- | --- |
| Initiate | `POST /transaction/initialize` — email, amount kobo, reference, `callback_url`, optional `subaccount`, `bearer: "account"`, `transaction_charge` | `POST /v3/payments` — tx_ref, amount naira, currency NGN, redirect_url, customer, optional `subaccounts: [{ id, transaction_charge_type: "flat", transaction_charge }]` |
| Verify | `GET /transaction/verify/:reference` | `GET /v3/transactions/verify_by_reference?tx_ref=` (never-seen tx ⇒ pending) |
| Webhook proof | `x-paystack-signature` = HMAC-SHA512(rawBody, secret key), constant-time compare | `verif-hash` header = configured secret hash, constant-time compare |
| Success event | `charge.success` + `data.status = success` | `charge.completed` + `data.status = successful` |
| Failure event | `charge.failed` / `reversed` | `data.status = failed` (other events ignored + acked) |
| Subaccount | `POST /subaccount` `{ business_name, settlement_bank, account_number, percentage_charge }` | `POST /v3/subaccounts` `{ account_bank, account_number, business_name, business_email, business_mobile, country, split_type: percentage, split_value }` |

**Why Flutterwave v3 and not v4:** v4 has no hosted checkout link (server-side charges only);
v3's hosted checkout keeps Hustla out of PCI scope and is what the frontend redirects to.

**Multi-provider routing.** `PaymentGateway` (`providers/payments.ts`) holds providers in
`PAYMENT_PROVIDER` order (`paystack,flutterwave`). `GET /providers` returns the checkout choices;
`initiate` resolves the chosen id (default: first); webhooks from any enabled provider are
verified by **its own** proof and only ever settle a payment whose `provider` column matches.
`PaymentGateway.listBanks()` returns the intersection of both providers' bank lists (codes from
first, names unified) and `resolveAccount()` requires **every** enabled provider to resolve the
account name — so a worker's payout account works whichever provider the customer picks.

**Nothing crosses gateways.** Money paid through Paystack settles through Paystack's subaccount;
money paid through Flutterwave settles through Flutterwave's. A payment made before the worker's
subaccount existed (or during a split fallback) is unsplit and settled manually by operations
(§12.3). Existing paid payments are never retro-split.

### 7.8 Payment confirmation — webhook and callback

**Goal:** a payment becomes `paid` exactly once, only when the provider confirms the exact amount in
NGN, no matter how the customer left the checkout.

![Payment confirmation via webhook and customer callback](diagrams/architecture-13-payment-confirmation.svg)

**Invariants**

- **Authenticity first.** A webhook without a valid provider proof is rejected before any database
  read. Mock mode returns 404 for webhooks so a misconfigured deployment can't accept unsigned
  events.
- **Exact settlement.** Amount must equal `payment.amount × 100` kobo and currency must be NGN
  (when present). A mismatch logs an error and leaves the payment pending for manual review.
- **Idempotency.** Providers retry webhooks; once `status = 'paid'` the handler short-circuits.
  Concurrent webhook/verify are safe because both use `WHERE status = 'COMPLETED'` on the booking
  and `WHERE status != 'paid'` on the payment.
- **Attribution.** A valid Paystack webhook can never settle a Flutterwave payment (and vice versa)
  because `payment.provider` must equal the verifying provider's name.
- **Single-use references.** Each `/initiate` abandons any previous `pending` row and creates a new
  `PAY-<seq>`, matching providers' single-use reference semantics.
- **Checkout URL safety.** The frontend only redirects to whatever `authorizationUrl` the API
  returns — which is always a provider-hosted URL (or `/pay/<reference>` in mock mode).

### 7.9 Payout account and provider subaccounts

**Goal:** once a worker saves a bank account, every future payment for that worker splits 90/10
automatically, on every enabled provider.

![Payout account setup and per-provider subaccounts](diagrams/architecture-14-payout-subaccounts.svg)

- **`ready` flag drives the UI.** `payoutAccountOf()` returns `ready: true` only when *every*
  enabled provider has a subaccount code. The worker's payout card shows **"Auto payout on"** when
  ready, **"Setting up"** otherwise. Enabling a second provider later makes existing workers
  temporarily "Setting up" until they re-save (one save creates the missing subaccount).
- **Provider quirks handled:**
  - Paystack subaccounts are identified by `subaccount_code`; updates are `PUT /subaccount/:code`.
  - Flutterwave subaccounts have a split code (`subaccount_id`) and a numeric `id` for updates
    (`subaccountRef`); Flutterwave requires `business_email` and `business_mobile` on create/update;
    duplicated account+bank pairs ("already exists") are looked up and reused; moving to another
    bank can't be an update, so a new subaccount is created.
  - Providers "forget" subaccounts when keys change (test↔live or rotated keys). `updateSubaccount`
    returning null/404 triggers automatic recreation; at charge time a provider rejecting the split
    falls back to an unsplit charge (one retry) so the customer isn't blocked.
- **Privacy.** The account number is stored only on `workers` and returned only to its owner in
  masked form (`toWorkerMe`); public worker views and search never include bank or payout fields.
  `resolveAccount` happens before anything is stored, so a typo can't send money to the wrong account.
- **Startup migration.** Workers with the legacy single-provider `subaccount_code` /
  `subaccount_ref` columns are migrated into the `subaccounts` map automatically on boot.

### 7.10 Disputes

**Goal:** give either side a way to flag a problem after acceptance, freeze the booking, and let a
human operator resolve it with an auditable outcome.

![Dispute flow](diagrams/architecture-15-disputes.svg)

- Restorable prior states: `ACCEPTED, IN_PROGRESS, COMPLETED, PAID, RATED`. Anything else falls
  back to `ACCEPTED`.
- A resolved dispute can't be resolved again (`409 INVALID_STATE`). The booking can be disputed
  again later from the restored state.

### 7.11 Two-sided ratings

- Allowed only once the booking is paid (`paid_at` set, status `PAID` or `RATED`), by either
  participant, rating 1–5 integer with an optional comment ≤ 500 chars.
- Direction is derived from the caller (`WORKER_TO_CUSTOMER` if the caller owns the worker row,
  otherwise `CUSTOMER_TO_WORKER`) — the client cannot choose the direction.
- One review per side per booking. Customer rating moves the booking to `RATED`.
- Worker search/profile ratings are computed live from `reviews` (`direction =
  CUSTOMER_TO_WORKER`); the worker's dashboard also shows their average.

### 7.12 Admin back-office

**Goal:** a single operator (env-configured account) can run verification, trust & safety and
finance reconciliation without touching the database.

![Admin back-office endpoints and actions](diagrams/architecture-16-admin-backoffice.svg)

| Screen | Data | Actions |
| --- | --- | --- |
| **Overview** | Users by role, workers by verification status (+ suspended), bookings by status (+ active), money collected / commission / payouts / pending count, pending verifications, open disputes | Read-only. |
| **Verifications** | PENDING/VERIFIED/REJECTED/ALL (pending first, max 200), `hasDocument` flag while PENDING | View private ID document; approve (worker goes live, doc deleted); reject with a 3–300-char reason (worker can resubmit, doc deleted). |
| **Disputes** | Open / resolved / all with timeline, payment status and money split | Resolve as `CUSTOMER` (cancel), `WORKER` or `DISMISSED` (restore) with a note. |
| **Workers** | All workers with phone, trade, area, availability, suspended, verification, rating, completed jobs; filter by status + text search | Toggle availability; suspend/unsuspend (suspended = hidden from search/profile, cannot be booked; can still log in and fix their profile). |
| **Bookings** | Filter by status, search, open detail | Read-only detail with timeline and commission/payout. |
| **Payments** | Ledger (`all|pending|paid|failed|abandoned`), totals always across all paid rows | Read-only reconciliation view. |

- Admin tokens are rejected by all user/worker routes and vice versa (`typ` check).
- Single account by design (`ADMIN_EMAIL` / `ADMIN_PASSWORD` env, no admin table, no admin signup).
  Production boot requires `ADMIN_EMAIL` containing `@` and `ADMIN_PASSWORD` ≥ 8 chars.

### 7.13 Freshness, mock mode and offline behaviour

- **Auto-refresh.** `useAutoRefresh(fn, { intervalMs = 10_000, enabled })` refreshes only while the
  document is visible and on `visibilitychange`/`focus`, so worker lists, booking state and payment
  status update without manual reloads — and hidden tabs don't burn quota.
- **Mock mode.** `NEXT_PUBLIC_API_MODE=mock` runs the whole UI against an in-browser store
  (`frontend/src/lib/mock/*`) with the identical API contract — useful for UI development and
  demos with zero backend. In mock mode the payment provider is `mock`: `initiate` returns
  `/pay/<reference>` (a simulated checkout page) and `/verify` settles it; the mock provider also
  simulates the bank list, account resolution (`0000000000` → 422) and deterministic subaccounts.
- **PWA.** Installable manifest, offline shell caching, responsive mobile-first layout
  (bottom tabs + safe areas) that switches to a desktop sidebar layout at `xl` (1280 px).
- **Maps.** OpenStreetMap tiles and the public OSRM router are called directly from the browser;
  the driving route is drawn in-app and never handed off to an external navigation app. No API key.

---

## 8. API surface reference

Base URL: `https://backend-13g4-iota.vercel.app/api` (prod) or `http://localhost:4000/api` (dev).
Responses are JSON; errors are `{ error: { code, message } }`. Authenticated routes expect
`Authorization: Bearer <token>`.

| Method & path | Auth | Body / query | Returns / notes |
| --- | --- | --- | --- |
| `GET /health` | — | — | `{ ok, service, time, providers: { email, idVerification, payments, storage, database }, demoApprove }` |
| `POST /waitlist` | — | `{ name, phone, role?, area?, tradeId? }` | `{ ok, position }`; idempotent per phone; IP-limited |
| `POST /auth/otp/request` | — | `{ email }` | `{ sent, expiresInSeconds, devCode? }`; IP + per-email throttled |
| `POST /auth/otp/verify` | — | `{ email, code }` | `{ status: "AUTHENTICATED", token, user }` or `{ status: "NEEDS_PROFILE", signupToken }` |
| `POST /auth/signup/complete` | signupToken | `{ signupToken, name, phone, role }` | `{ token, user }`; `409 PHONE_IN_USE` |
| `GET /auth/me` | user | — | `{ user, workerProfile }` |
| `PATCH /me` | user | `{ name }` | updated user |
| `GET /workers/search` | — | `tradeId`, `area` or `lat`+`lng`, `sort=nearest\|rating\|available` | `{ workers, center }` — verified, onboarded, not suspended |
| `GET /workers/banks` | user | — | `{ banks: [{ code, name }] }` (24 h cache) |
| `GET /workers/me` | worker | — | worker profile + stats + payout (masked) |
| `PUT /workers/me` | worker | `{ tradeId, bio, area, lat, lng, rateFrom, photoUrl?, portfolio? }` | updated profile |
| `PATCH /workers/me/availability` | worker | `{ available }` | updated profile |
| `POST /workers/me/payout` | worker | `{ bankCode, accountNumber }` | profile with `payout.ready`; `422 PAYOUT_ACCOUNT_INVALID`, `502 PAYOUT_*` |
| `POST /workers/me/verification` | worker | `{ idType, idNumber, documentUrl }` | profile with `verification_status` |
| `POST /workers/me/demo-approve` | worker | — | profile; 404 unless `ALLOW_DEMO_APPROVE` |
| `GET /workers/:id` | — | — | public profile + reviews (verified, onboarded, not suspended) |
| `POST /bookings` | customer | `{ workerId, description, address, scheduledDate, scheduledTime, budget?, area?, lat?, lng? }` | 201 booking view |
| `GET /bookings` | user | — | own bookings (customer) or assigned (worker), newest first |
| `GET /bookings/:id` | participant | — | booking view (role-aware visibility) |
| `POST /bookings/:id/accept` | worker | `{ price }` | booking |
| `POST /bookings/:id/decline` | worker | `{ reason? }` | booking |
| `POST /bookings/:id/start` | worker | — | booking |
| `POST /bookings/:id/complete` | worker | — | booking |
| `POST /bookings/:id/cancel` | customer | `{ reason? }` | booking |
| `POST /bookings/:id/dispute` | participant | `{ reason }` | booking |
| `POST /bookings/:id/rate` | participant | `{ rating, comment? }` | booking |
| `GET /payments/providers` | — | — | `{ providers: [{ id, label }] }` |
| `POST /payments/initiate` | customer | `{ bookingId, provider? }` | `{ authorizationUrl, reference, mock }` |
| `POST /payments/verify` | customer | `{ reference }` | booking; `409 PAYMENT_PENDING / PAYMENT_FAILED` |
| `POST /payments/webhook` | provider proof | provider payload | `{ received: true }`; `401 INVALID_SIGNATURE`; `404` in mock mode |
| `POST /uploads` | user | multipart `file` + `purpose=portfolio\|id` | `{ url }` (ID purpose: workers only) |
| `POST /admin/login` | — | `{ email, password }` | `{ token, email, expiresInSeconds }`; IP-limited |
| `GET /admin/me` | admin | — | `{ email }` |
| `GET /admin/stats` | admin | — | overview aggregates |
| `GET /admin/verifications` | admin | `status=PENDING\|VERIFIED\|REJECTED\|ALL` | `{ verifications }` |
| `GET /admin/verifications/:id/document` | admin | — | private image bytes, `no-store`, `nosniff` |
| `POST /admin/verifications/:id/approve` / `reject` | admin | `{ note }` (reject) | verification |
| `GET /admin/disputes` | admin | `status=open\|resolved\|all` | `{ disputes }` |
| `POST /admin/disputes/:id/resolve` | admin | `{ outcome, note? }` | booking |
| `GET /admin/workers` | admin | `status`, `q` | `{ workers }` |
| `PATCH /admin/workers/:id` | admin | `{ available?, suspended? }` | worker |
| `GET /admin/bookings` / `GET /admin/bookings/:id` | admin | `status`, `q` | `{ bookings }` (max 500) / booking |
| `GET /admin/payments` | admin | `status=all\|pending\|paid\|failed\|abandoned` | `{ payments, totals }` |

**Stable error codes** (selected): `UNAUTHORIZED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404,
`VALIDATION` 400, `INVALID_STATE` 409, `TOO_MANY_REQUESTS` 429, `INVALID_OTP` / `OTP_REQUIRED` /
`OTP_EXPIRED` / `TOO_MANY_ATTEMPTS`, `PHONE_IN_USE` 409, `ALREADY_RATED` 409, `INVALID_PROVIDER`
400, `PAYMENT_PENDING` / `PAYMENT_FAILED` / `PAYMENT_UNAVAILABLE` 409, `PAYOUT_ACCOUNT_INVALID`
422, `PAYOUT_SUBACCOUNT_FAILED` 502, `UPLOAD_FAILED` 400, `INVALID_SIGNATURE` 401,
`INVALID_CREDENTIALS` 401, `EMAIL_FAILED` 502, `INTERNAL` 500.

---

## 9. Security layer (summary)

The full security design — threat model, every control, compliance and runbooks — is in
[SECURITY.md](SECURITY.md). In one view:

![Security layer summary](diagrams/architecture-17-security-summary.svg)

---

## 10. Configuration and environment

Names only — **values live in the hosting dashboard** (or `backend/.env` locally) and never in git
or in `NEXT_PUBLIC_*` variables. See [`backend/README.md`](../backend/README.md) for full text.

| Variable | App | Purpose / default |
| --- | --- | --- |
| `NODE_ENV` | backend | `production` enables all guards |
| `PORT` | backend | 4000 locally |
| `JWT_SECRET` | backend | ≥ 32 random chars (required in prod); signs all tokens and OTP HMAC |
| `DATABASE_URL` | backend | Postgres URI (Supabase pooler); empty → local SQLite |
| `DATABASE_PATH` | backend | SQLite file path (dev) |
| `STORAGE_PROVIDER` | backend | `local` (dev) or `supabase` (prod) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLIC_BUCKET`, `SUPABASE_PRIVATE_BUCKET` | backend | Supabase storage (service-role key is server-only) |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB`, `PUBLIC_URL` | backend | Local storage + URL prefix; upload cap (default 3 MB) |
| `EMAIL_PROVIDER`, `BREVO_API_KEY`, `BREVO_BASE_URL`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | backend | `console` (dev) / `brevo` (prod) |
| `OTP_DEV_CODE`, `OTP_EXPIRES_SECONDS`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_MAX_ATTEMPTS` | backend | Dev code forbidden in prod; defaults 300 s / 30 s / 5 |
| `ID_VERIFY_PROVIDER` | backend | `manual` (prod) or `auto` (demo) |
| `PAYMENT_PROVIDER` | backend | `mock` \| `paystack` \| `flutterwave` \| list e.g. `paystack,flutterwave` |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_BASE_URL` | backend | Required when paystack enabled |
| `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_SECRET_HASH`, `FLUTTERWAVE_BASE_URL` | backend | Required when flutterwave enabled (v3 key + webhook secret hash) |
| `FRONTEND_URL`, `ADMIN_URL`, `CORS_ORIGINS` | backend | CORS allowlist |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | backend | Single operator account (prod boot requires ≥ 8-char password) |
| `ALLOW_DEMO_APPROVE` | backend | Defaults to `!production`; keep `false` in prod |
| `NEXT_PUBLIC_API_MODE`, `NEXT_PUBLIC_API_URL` | frontend / admin | `live` + `<api-host>/api` (or `mock` for frontend) |
| `NEXT_PUBLIC_DEMO_TOOLS`, `NEXT_PUBLIC_DEMO_HINT` | frontend / admin | Dev-only hints; drop in production |

**Provider dashboards:** Paystack → Webhook URL `https://<api-host>/api/payments/webhook`;
Flutterwave → same URL + **Secret hash** equal to `FLUTTERWAVE_SECRET_HASH` (sent back as
`verif-hash`). Changing any Vercel env var requires a redeploy.

---

## 11. Non-functional design, free-tier economics and scaling path

### 11.1 Performance characteristics

| Path | Work done | Expected latency (warm) |
| --- | --- | --- |
| `GET /workers/search` | 1 indexed query + in-memory distance/sort | tens of ms + DB RTT |
| `POST /bookings` | 1 counter tx + insert | single round trip |
| Payment initiate | 1–2 DB writes + 1 provider HTTPS call | provider-bound (~0.5–1.5 s) |
| Webhook | 1 select + 1 transaction | < 100 ms (provider retries on timeout) |
| Uploads | memory buffer ≤ 3 MB → one storage PUT | storage-bound |
| Bank list | cached 24 h per instance | first call only per cold instance |

Pooling: `postgres.ts` uses a `pg` pool; ids from a single `counters` row are serialized by DB
row locking inside transactions. All list queries are scoped/indexed (`idx_workers_search`,
`idx_bookings_customer`, `idx_bookings_worker`, `idx_bookings_status`, `idx_reviews_worker`,
`idx_payments_booking`). Admin lists are capped (`LIMIT 200/500`).

### 11.2 Free-tier envelopes (and what breaks first)

| Limit | Value | Mitigation in the design |
| --- | --- | --- |
| Brevo | 300 emails/day | OTP per-email cooldown + per-IP limits; single-purpose emails only |
| Vercel function body | 4.5 MB | `MAX_UPLOAD_MB=3`, single file per request |
| Vercel function duration | 30 s | No long-running jobs; provider calls are single short HTTPS requests |
| Supabase Storage | 1 GB, 5 MB/file bucket cap | Images only, UUID names, ID docs deleted on decision; portfolio limited to 8 items |
| Supabase Postgres | 500 MB | Normalised rows, capped JSON fields (portfolio ≤ 8, comments ≤ 500 chars) |
| OSM/OSRM public | fair use | Light traffic OK; swap URL constants for a commercial tile/router when growth demands |

### 11.3 Reliability and idempotency

- Payments settle through **two independent paths** (webhook + callback verify) that converge on
  one guarded transition; webhook replay is a no-op.
- Split initialisation has an **automatic unsplit fallback** so a provider-side subaccount problem
  never blocks a customer's payment; the fallback is logged for manual settlement.
- Provider admin operations (subaccount create/update) attempt **update → recreate → reuse
  duplicate**, so key rotations and provider-side deletions self-heal.
- ID verification tolerates **resubmission**: old pending rows and files are cleaned up atomically.
- Seeded demo data is inserted **only when the database is empty**; boot is idempotent.

### 11.4 Observability

- Vercel **Runtime Logs** carry tagged console lines: `[payments] provider action failed: HTTP
  <status> <provider message>`, `[payments] split initialisation failed for <ref> (HTTP <status>)`,
  `[webhook] ignoring paid event for <ref>: amount or currency mismatch`, `[otp] Email delivery
  failed: …`, `[error] METHOD url <stack>`, `[boot] API failed to start`.
- Logs deliberately exclude secrets, full provider payloads, raw ID numbers and customer PII in
  payload form (references and messages only).
- `GET /api/health` reports which providers are active (no secrets) for quick environment checks.
- The 48-check smoke suite (`pnpm smoke`, plus `pnpm smoke:pg` on PostgreSQL) exercises the full
  contract end-to-end against in-process fake Paystack/Flutterwave servers, including signed
  webhooks, split payouts, recovery, rate limiting and upload hardening.

### 11.5 Testing strategy

| Layer | How | Coverage |
| --- | --- | --- |
| API contract | `backend/src/scripts/smoke.ts` (48 checks) on throwaway SQLite | Waitlist, OTP auth, signup, search, booking lifecycle, mock + Paystack + Flutterwave checkout (signed webhooks, verify, amount mismatch, replay), payout setup + split + recovery, multi-provider, ratings, disputes, onboarding, verification, uploads + private isolation + sniffing, admin endpoints, rate limits, malformed JSON |
| PostgreSQL parity | `pnpm smoke:pg` (PGlite over real wire protocol) | Schema, `?`→`$n` rewriting, row normalisation |
| Type safety | `pnpm typecheck` (backend), `tsc --noEmit` (frontend, admin) | Compile-time |
| Lint/build | `pnpm lint`, `pnpm build` | Next.js + ESLint |

### 11.6 Scaling path

**What holds at 10× traffic without change:** the stateless API (horizontal serverless instances),
Postgres with pooler, Supabase Storage, provider-hosted checkout, split payouts at charge time.
Provider subaccounts mean payout volume does not add platform work.

**What to upgrade, in order, when growth arrives:**

1. **Rate limiting** → move limits to a shared store (e.g. Upstash Redis) so they apply across
   instances and survive cold starts.
2. **Bank list cache** → shared cache (current cache is per warm instance).
3. **Geospatial search** → add PostGIS or a bounding-box prefilter + pagination when worker count
   makes in-memory ranking over one trade's verified workers heavy.
4. **Admin users/roles** → admin table with roles (reviewer vs finance), audit log table.
5. **Automated refunds/escrow** → provider refund APIs, ledger table with double-entry postings;
   dispute outcomes trigger refunds instead of manual steps.
6. **Notifications** → push/SMS/email status updates with a queue; keep OTP path isolated.
7. **In-app chat** → separate realtime service; never route messages through the payments API.
8. **Maps** → commercial tiles + self-hosted OSRM.
9. **Observability** → structured logs + error tracking + alerting on `[boot]`, `[webhook]
   ignoring`, `[payments] split initialisation failed` and payment provider error rates.
10. **Database** → paid Supabase tier/read replicas; migrations folder instead of idempotent schema
    (the current schema is additive and idempotent, which is enough while the model is small).

---

## 12. Failure modes and operational runbooks

### 12.1 Symptom → cause → action

| Symptom | Likely cause | Where to look | Action |
| --- | --- | --- | --- |
| Customer taps Pay, sees 502 / "could not start payment" | Provider key wrong/rotated, or provider rejects the split | Runtime Logs: `[payments] flutterwave/paystack initiate failed: HTTP <status> …` | Fix env key, redeploy; split failures already fall back to unsplit |
| Payout save fails ("couldn't set up your payout account") | Subaccount create/update rejected (e.g. missing required field, duplicate account) | Runtime Logs: `[payments] … subaccount create/update failed: HTTP <status> <provider message>` | Fix payload/logic; worker retries; duplicates are looked up and reused |
| Worker shows "Setting up" instead of "Auto payout on" | No subaccount for one enabled provider (e.g. provider added after they saved) | `GET /workers/me` → `payout.ready` | Worker opens profile → "Update payout account" once; or re-save |
| Payment stuck `pending` after customer paid | Callback closed before redirect AND webhook not configured | Provider dashboard webhook URL + Vercel logs | Configure webhook URL (+ secret hash for Flutterwave); customer can also press Pay again |
| Webhook returns 401 in provider logs | Wrong secret hash / rotated key / wrong URL | Vercel Request Logs + logs `[webhook] …` lines | Set `FLUTTERWAVE_SECRET_HASH` to match dashboard; check keys match environment |
| Log line `[webhook] ignoring paid event for <ref>: amount or currency mismatch` | Price drift / wrong currency / test manipulation | Payments ledger for `<ref>` | Investigate; payment stays pending until verified manually |
| Log line `[payments] split initialisation failed for <ref>; retrying without subaccount` | Stale/disabled subaccount (key rotation, provider-side deletion) | Worker's saved payout | Payment succeeded unsplit → settle manual; worker re-saves payout to recreate subaccount |
| `[otp] Email delivery failed` | Brevo quota (300/day) or invalid sender key | Brevo dashboard + logs | Top up/wait, verify sender, check key; IP limits protect quota |
| `[boot] API failed to start` | Missing required env (prod guards) | Vercel Logs | Fix env, redeploy |
| Admin login 429 | 10 attempts / 15 min per IP exceeded | — | Wait for window or use a different network |

### 12.2 Manual settlement of an unsplit payment (operations checklist)

When a payment is `paid` but was charged without a split (worker had no provider subaccount at
charge time, or the split fallback fired), the full amount sits in the provider's main account:

1. Confirm the payment reference in the admin **Payments** ledger: `amount`, `payout` (90 %), `commission` (10 %), `provider`, `paid`.
2. From the provider dashboard (or your provider balance), transfer the worker's `payout` amount to the bank account saved on the worker (place payout record; do not credit from the platform bank account unless you choose to absorb provider fees).
3. The platform keeps `commission` (which is still reduced by the provider's own transaction fee).
4. Ask the worker to re-save the payout account (profile → "Update payout account") so new payments split automatically.
5. Note the manual transfer against the payment reference in your finance records.

### 12.3 Secret rotation runbook (no secret values ever in chat, tickets or memory)

1. Rotate the secret in the provider/host dashboard (Flutterwave → regenerate v3 **Secret key**;
   Paystack → roll secret key; Brevo → new API key; JWT → new 32+ char random string; Supabase →
   roll service-role key; `FLUTTERWAVE_SECRET_HASH` → new random string, then paste the same value
   into the Flutterwave dashboard webhook Secret hash).
2. Update the Vercel env var in place and **redeploy** the affected project(s).
3. For payment key rotations: worker subaccounts belong to the key that created them, so payment
   initiations fall back to unsplit (logged) until each worker re-saves their payout account, which
   automatically recreates subaccounts under the new key. Notify active workers or bulk-run the
   payout save from admin operations if needed.
4. For `JWT_SECRET`: all sessions and pending OTPs are invalidated; users simply log in again.
5. Verify with `GET /api/health` (provider names), then run a test payment and check the webhook
   delivery in the provider dashboard.

### 12.4 Release checklist (the workflow this repo follows)

1. Edit → `cd backend && pnpm typecheck && pnpm smoke` (and `pnpm smoke:pg` for DB changes);
   `frontend`/`admin`: `tsc --noEmit`, `pnpm lint`, `pnpm build` when touched.
2. Commit with a clear one-line message → annotated tag (`vX.Y.Z`) → `git push origin main --tags`.
3. Confirm Vercel deployed the tagged commit (Deployments list shows the commit).
4. For env changes: update in Vercel → redeploy → verify health.
5. Update project memory/notes (never secret values).

---

## Appendix A — Glossary

| Term | Meaning |
| --- | --- |
| **PWA** | Progressive Web App — installable Next.js app for customer and worker. |
| **Gateway / PaymentGateway** | The multi-provider facade that fans out to Paystack/Flutterwave/mock. |
| **Subaccount** | A provider-side child account attached to a worker's bank; charges routed to it split automatically. |
| **Platform fee / commission** | Hustla's 10 % (`COMMISSION_PERCENT`), recorded per payment and charged at split time. |
| **Payout** | 90 % owed to the worker (`amount − commission`). |
| **Split payment** | Provider feature that sends payout directly to the subaccount and keeps the fee in the main account at charge time. |
| **Unsplit fallback** | Charging without a subaccount when the split is rejected; settled manually afterwards. |
| **Onboarding complete** | Worker has filled trade, bio, area, rate; still needs verification to go live. |
| **Verified** | Admin-approved ID; the precondition for appearing in search and being booked. |
| **Signup token** | Short-lived JWT (`typ: signup`) issued after OTP verify for a new email; proves email ownership for `/signup/complete`. |
| **Status before dispute** | Snapshot of a booking's status when disputed so the admin can restore it exactly. |
| **Mock mode** | `PAYMENT_PROVIDER=mock` (backend) / `NEXT_PUBLIC_API_MODE=mock` (frontend) — no real money, simulates the contract. |
