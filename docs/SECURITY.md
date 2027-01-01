# Hustla — Security Architecture & Operations

> **Companion to [ARCHITECTURE.md](ARCHITECTURE.md).** That document explains how the system works;
> this one explains how it is defended: assets, threat model, each security layer, every control
> with the code that implements it, compliance (NDPA 2023 / GAID 2025), secret management, and the
> runbooks for when something goes wrong.
>
> **Rule zero:** no secret value ever appears in this repository, in chat, in tickets, in memory
> notes, in `NEXT_PUBLIC_*` variables, or in logs. This document only ever names variables.
>
> **Implemented as of `v0.12.0`.**

---

## Table of contents

1. [Security philosophy](#1-security-philosophy)
2. [Assets and threat model](#2-assets-and-threat-model)
3. [Security layers at a glance](#3-security-layers-at-a-glance)
4. [Identity and authentication layer](#4-identity-and-authentication-layer)
5. [Authorization and business-logic layer](#5-authorization-and-business-logic-layer)
6. [Money integrity and payment security](#6-money-integrity-and-payment-security)
7. [Input handling and injection defence](#7-input-handling-and-injection-defence)
8. [File upload and storage security](#8-file-upload-and-storage-security)
9. [Privacy and data protection (NDPA 2023 / GAID 2025)](#9-privacy-and-data-protection-ndpa-2023--gaid-2025)
10. [Rate limiting and abuse prevention](#10-rate-limiting-and-abuse-prevention)
11. [Transport, browser and hosting hardening](#11-transport-browser-and-hosting-hardening)
12. [Secret management](#12-secret-management)
13. [Configuration safety guards](#13-configuration-safety-guards)
14. [Error handling and logging hygiene](#14-error-handling-and-logging-hygiene)
15. [Security verification](#15-security-verification)
16. [Known limitations and hardening roadmap](#16-known-limitations-and-hardening-roadmap)
17. [Incident response runbooks](#17-incident-response-runbooks)

---

## 1. Security philosophy

Hustla is a two-sided marketplace that moves real money and handles identity documents, so the
security design follows five principles that are visible throughout the code:

1. **The server is the only authority.** Both frontends are untrusted clients. Roles,
   participation, state transitions, ownership and amounts are all decided in the API. A modified
   browser cannot accept someone else's booking, pay a different price, or read another user's job.
2. **Deny by default, prove everything.** Authenticated routes require a typed JWT; admin routes
   require an admin JWT; webhooks require the provider's cryptographic or shared-secret proof;
   uploads require an authenticated user *and* a real image signature; money requires an exact
   amount match in NGN.
3. **Data minimisation.** Collect and store only what the process needs: no raw ID numbers, no
   card data, no bank details in public views, ID photos deleted the moment a decision is made.
4. **Fail closed and fail safe.** Production refuses to boot with a weak or missing security
   config. A bad webhook is rejected before touching the database. A split-payment failure falls
   back to a safe *unsplit* charge rather than blocking the customer. Unexpected errors return a
   generic 500.
5. **Least privilege and least exposure.** Secrets live only in the host environment and reach only
   the code that needs them; logs carry status codes and messages, never keys or documents.

---

## 2. Assets and threat model

### 2.1 What we protect

| Asset | Where it lives | Why it matters |
| --- | --- | --- |
| Payment provider secret keys (Paystack, Flutterwave) + Flutterwave secret hash | Vercel env / `backend/.env` only | Full control of the provider account and split payouts |
| Supabase service-role key | Vercel env / local `.env` only | Full database and private-bucket access |
| `JWT_SECRET` | Vercel env / local `.env` only | Signs user, signup and admin sessions and HMACs OTP codes |
| Brevo API key, admin password | Vercel env / local `.env` only | Email sending, back-office access |
| Customer accounts and PII (name, email, phone, address, optional pin) | Postgres | Personal data under NDPA/GAID |
| ID documents and verification results | Private bucket + Postgres | Sensitive identity data |
| Worker bank details and provider subaccounts | Postgres + provider | Money destination |
| Payment records and ledger | Postgres + provider | Financial truth and commission |
| Booking conversations (job description, reasons, notes) | Postgres | Trust & safety evidence |

### 2.2 Who attacks, and how

| Actor | Capability | Goal | Primary controls |
| --- | --- | --- | --- |
| **Anonymous internet** | Calls public endpoints (`/health`, `/waitlist`, `/auth/*`, `/workers/search`, `/workers/:id`, `/payments/providers`, `/payments/webhook`, `/admin/login`) | Scrape worker data, spam waitlist/OTP email quota, brute-force OTP codes or the admin password, forge payment webhooks, enumerate | Rate limits (IP + email), HMAC-stored OTP with 5-attempt lock, constant-time admin compare + IP limit, webhook signature proofs, minimal public projections |
| **Malicious or curious customer** | Own user JWT | Read another user's bookings or PII, pay less, rate without paying, dispute to escape payment, upload private files | `participantBooking` + exact-side guards, server-side price (`agreed_price`), paid-only ratings, state machine, upload role check |
| **Malicious or curious worker** | Own worker JWT | Get paid without doing the work, see customer details before accepting, change another worker's payout, bypass verification | Customer controls accept of price and marks job complete; address/phone/pin only after accept; worker endpoints scoped to own `user_id`; verified-only discovery; admin review |
| **Compromised user account** | Valid user JWT (e.g. leaked email code) | Abuse the account, move payouts | 30-day session, worker payout changes re-resolved against bank and provider, no direct bank number edit after acceptance, admin can suspend workers |
| **Compromised provider/third party** | Forged webhook or API error | Mark unpaid bookings paid, leak data | Webhook HMAC/secret-hash proofs, exact amount + currency + provider attribution, DB-scoped queries |
| **Insider / operator error** | Admin token, deployment access | Misuse data, misconfigure env, settle wrong | Single env admin, constant-time login, ID docs deleted on decision, ledger visible, env guards, no secrets in repo |
| **Opportunistic file attacker** | Uploads form | Upload malware/HTML disguised as an image, store non-image blobs, write into private area | Auth required, size cap, MIME allowlist, magic-byte sniffing, UUID names, ID-purpose is worker-only, private area never served |

### 2.3 Trust boundaries

```mermaid
flowchart TB
  subgraph TB1["Untrusted zone — the public internet"]
    B["Browsers (customer, worker, admin)"]
    ATK["Attackers / bots"]
  end
  subgraph TB2["Semi-trusted — provider dashboards / servers"]
    PV["Paystack / Flutterwave servers"]
    BR["Brevo"]
  end
  subgraph TB3["Trusted — Vercel runtime"]
    FE["Next.js apps (static + edge headers)"]
    API["Express API (the only component with secrets)"]
  end
  subgraph TB4["Data zone — Supabase, reachable only with service-role key"]
    DB[("Postgres")]
    PUB[("public bucket")]
    PRIV[("private bucket")]
  end

  B -->|"HTTPS + JWT, all input untrusted"| FE
  FE -->|"HTTPS REST, CORS allowlist"| API
  PV -->|"webhook, must present proof"| API
  API -->|"key-authenticated HTTPS"| BR
  API -->|"key-authenticated HTTPS"| PV
  API -->|"pooler URI"| DB
  API -->|"service-role key — server only"| PUB
  API -->|"service-role key — server only, never served"| PRIV
  ATK -.->|"blocked/limited by boundaries above"| FE
  ATK -.->|"rate-limited, signature-checked"| API
```

Boundaries enforced in code:

- Nothing outside the API talks to Supabase or providers directly.
- Browser apps receive no provider keys, no service-role key, no database credentials. The only
  client env vars are `NEXT_PUBLIC_API_MODE`, `NEXT_PUBLIC_API_URL` and dev hint flags.
- Providers' webhook calls are unauthenticated by session, so they are authenticated by proof
  (HMAC or shared hash) before any write.

---

## 3. Security layers at a glance

```mermaid
flowchart LR
  L1["<b>Layer 1 · Edge</b><br/>HTTPS · HSTS · CORS allowlist<br/>security headers · nosniff<br/>trust proxy = 1"] --> L2["<b>Layer 2 · Identity</b><br/>Email OTP (HMAC, expiry, attempts,<br/>single-use, cooldown, IP limits)<br/>typed HS256 JWTs · admin login"]
  L2 --> L3["<b>Layer 3 · Authorization</b><br/>requireAuth / requireWorker /<br/>requireAdmin · participantBooking ·<br/>exact-side checks · state machine"]
  L3 --> L4["<b>Layer 4 · Input &amp; Data</b><br/>shape + bounds validation ·<br/>parameterised SQL · explicit column<br/>updates · view projections (PII gating)"]
  L4 --> L5["<b>Layer 5 · Money</b><br/>server-side price · provider proof ·<br/>exact amount + NGN · provider<br/>attribution · idempotency · split salts"]
  L5 --> L6["<b>Layer 6 · Assets</b><br/>magic-byte upload sniffing ·<br/>private bucket never served ·<br/>admin-only doc stream · delete on decision"]
  L6 --> L7["<b>Layer 7 · Ops</b><br/>env guards · secret separation ·<br/>log hygiene · rate limits ·<br/>48-check smoke suite · rotation runbooks"]
```

---

## 4. Identity and authentication layer

### 4.1 Email OTP — the only user login

Implemented in [`backend/src/routes/auth.ts`](../backend/src/routes/auth.ts).

| Control | Implementation |
| --- | --- |
| Email normalisation | Trim + lowercase before storing/looking up; `isValidEmail` shape check |
| Code generation | `crypto.randomInt(0, 1_000_000)` zero-padded to 6 digits (CSPRNG) |
| Code at rest | `HMAC-SHA256(JWT_SECRET, "<email>:<code>")` — plaintext code never stored; leaks of the table do not reveal codes |
| Comparison | `crypto.timingSafeEqual` on decoded hash buffers, after a store round-trip that visits the row |
| Expiry | `OTP_EXPIRES_SECONDS` (default 300 s); expired rows are deleted and rejected (`OTP_EXPIRED`) |
| Attempt cap | `OTP_MAX_ATTEMPTS` (default 5); each wrong code increments `attempts`; at cap → `429 TOO_MANY_ATTEMPTS`, a new code is required |
| Single use | Row deleted on successful verification |
| Resend cooldown | 30 s per email (`last_sent_at`) — protects users from mail spam and Brevo quota |
| Per-IP limits | 20 requests / 15 min and 30 verify attempts / 15 min with `Retry-After` |
| Dev code | `OTP_DEV_CODE` defaults to `123456` outside production; **production refuses to boot if set**; dev responses include `devCode` only outside production |
| Enumeration resistance | `otp/verify` returns the same generic message for wrong codes and does not reveal whether an email exists (new emails get a `signupToken`, existing users get a `token`) |
| Delivery failure | Brevo errors → `502 EMAIL_FAILED`; nothing stored, nothing leaked |

### 4.2 Session tokens (JWT)

Implemented in [`backend/src/lib/jwt.ts`](../backend/src/lib/jwt.ts) and
[`backend/src/middleware/auth.ts`](../backend/src/middleware/auth.ts).

| Token | `typ` claim | Lifetime | Claims | Accepted by |
| --- | --- | --- | --- | --- |
| User | `auth` | 30 days | `sub = user.id` | `requireAuth` routes only |
| Signup | `signup` | 30 minutes | `email` | `POST /api/auth/signup/complete` only |
| Admin | `admin` | 12 hours | `sub = admin email` | `requireAdmin` routes only |

- **Algorithm pinned.** All verifiers pass `algorithms: ["HS256"]`, blocking `alg: none` and
  algorithm-confusion attacks.
- **Type separation.** Each verifier checks `typ`: a signup token can't be used as a session, a
  user token can't reach the back-office, and an admin token can't call worker/customer endpoints.
- **Live user lookup.** `requireAuth` loads the user row on every request; deleted users are
  immediately locked out, and `user.role` is always the database's value, not the token's.
- **Secret strength.** Production requires `JWT_SECRET` ≥ 32 characters or refuses to start.
- **Storage & transport.** Tokens are sent as `Authorization: Bearer …`; never in URLs or cookies;
  no CORS credentials (`cors` is configured with an origin allowlist and no `credentials: true`).
  The frontends keep the token in `localStorage` (see §11.4 for the XSS trade-off and the headers
  that mitigate it).

### 4.3 Admin login

- Single account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` env; no admin registration endpoint and no
  admin table, so there is no admin account-takeover surface beyond the env secret itself.
- Email compared lowercased; **both email and password compared in constant time** via
  `sha256` + `crypto.timingSafeEqual`, so response timing leaks neither prefix nor length.
- Same generic `401 INVALID_CREDENTIALS` for wrong email or wrong password (no enumeration).
- **Per-IP limit:** 10 attempts per 15 minutes (`RateLimiter` in `routes/admin.ts`), then `429` with
  `Retry-After` — brute-force resistance.
- Admin JWT lifetime is only 12 hours, much shorter than user sessions.
- Admin app stores its token under its own `localStorage` key and logs out on any 401
  (`hustla-admin-unauthorized` event).
- Production boot requires an email containing `@` and a password ≥ 8 characters.

---

## 5. Authorization and business-logic layer

### 5.1 Role matrix (who can call what)

| Route group | Anonymous | Customer | Worker | Admin |
| --- | --- | --- | --- | --- |
| `/api/health`, `/api/waitlist` | ✅ | ✅ | ✅ | ✅ |
| `/api/auth/otp/*`, `/signup/complete` | ✅ | — | — | — |
| `/api/workers/search`, `/api/workers/:id` | ✅ (verified only) | ✅ | ✅ | ✅ |
| `/api/payments/providers` | ✅ | ✅ | ✅ | ✅ |
| `/api/payments/webhook` | provider proof only | — | — | — |
| `/api/auth/me`, `/api/me` | — | ✅ | ✅ | — |
| `/api/workers/me*`, `/api/workers/banks` | — | — | ✅ (own worker row) | — |
| `/api/uploads` | — | portfolio only | portfolio + ID | — |
| `/api/bookings` create | — | ✅ | ❌ (`FORBIDDEN`) | — |
| `/api/bookings` list/get | — | own bookings | bookings assigned to them | — |
| accept / decline / start / complete | — | ❌ | ✅ worker must own the booking | — |
| cancel | — | ✅ customer must own the booking | ❌ | — |
| dispute / rate | — | participant | participant | — |
| `/api/payments/initiate`, `/verify` | — | ✅ customer must own the booking | ❌ | — |
| `/api/admin/*` (except login) | — | ❌ | ❌ | ✅ admin JWT only |

### 5.2 Ownership: no IDOR

- **Bookings.** Every `/:id` route first calls `participantBooking(db, user, id)`
  ([`services/access.ts`](../backend/src/services/access.ts)): 404 if the booking doesn't exist (or
  its worker row is missing), 403 if the caller is neither the booking's customer nor its worker.
  Then each handler checks the *specific* side allowed for that action — e.g. `accept` requires
  `worker.user_id === user.id`, `cancel` requires `booking.customer_id === user.id`. Sequential ids
  (`b_2045`) are therefore not guessable into other people's jobs.
- **List scoping.** `GET /api/bookings` filters by `customer_id = user.id` or `worker_id = worker.id`
  from the authenticated user, never from a query parameter.
- **Worker endpoints.** `requireWorker(db, user)` loads the worker row by `user_id = user.id`; the
  worker id is never taken from the request body for mutations.
- **Payments.** `/verify` resolves the payment by reference, then goes through
  `participantBooking` + `customer_id === user.id`; `/initiate` does the same and requires the
  booking to be `COMPLETED` with an `agreed_price`.
- **Uploads.** The storage write path is chosen server-side; there is no client-supplied path or
  filename.
- **Admin.** `requireAdmin` validates the admin token; admin endpoints accept ids as params but
  only act on the entities they name, and are themselves admin-only.

### 5.3 State machine as an authorization mechanism

Every booking action asserts the required current status before writing:
`accept/decline` only from `REQUESTED`, `start` only from `ACCEPTED`, `complete` only from
`IN_PROGRESS`, `cancel` only from `REQUESTED|ACCEPTED`, `dispute` only from
`ACCEPTED|IN_PROGRESS|COMPLETED|PAID|RATED`, ratings only when `paid_at` is set and status is
`PAID|RATED`, payment `initiate`/`verify` only when the booking is `COMPLETED`, approve/reject only
for `PENDING` verifications, dispute resolve only for unresolved `DISPUTED` bookings. Wrong-state
calls return `409 INVALID_STATE` without revealing other data.

### 5.4 Cross-cutting guards

- **Suspension.** `suspended = 1` hides a worker from search and public profiles and makes
  `POST /bookings` return 404 ("no longer available"); the worker can still log in to fix their
  profile. Admin can suspend instantly from the back-office.
- **Verification gate.** Only `VERIFIED ∧ onboarding_complete ∧ ¬suspended` workers are returned by
  search or visible at `/workers/:id`; only `VERIFIED` workers can be booked.
- **Price integrity.** The customer never sends an amount: `agreed_price` is set by the worker's
  accept, and `payments.amount/commission/payout` are computed from `agreed_price` server-side.
- **Demo approve.** `POST /api/workers/me/demo-approve` is disabled by default in production
  (`ALLOW_DEMO_APPROVE` must be explicitly `true`); it is meant only for local demos.

---

## 6. Money integrity and payment security

### 6.1 Card data never touches Hustla

Customers are redirected to Paystack or Flutterwave **hosted checkout**; Hustla only stores the
`authorizationUrl` returned by the provider, the reference and the amounts. This keeps the platform
out of PCI DSS scope: no PAN, CVV or expiry ever reaches our servers or browser storage.

### 6.2 Authenticity of payment events

| Entry point | Proof required | Implementation |
| --- | --- | --- |
| `POST /api/payments/webhook` (Paystack) | `x-paystack-signature` must equal `HMAC-SHA512(rawBody, PAYSTACK_SECRET_KEY)` | Computed over the **raw body** captured by `express.json({ verify })`; compared with `crypto.timingSafeEqual`; a missing/bad signature returns `401 INVALID_SIGNATURE` before any DB read |
| `POST /api/payments/webhook` (Flutterwave) | `verif-hash` header must equal `FLUTTERWAVE_SECRET_HASH` | Constant-time compare; same `401` path |
| `POST /api/payments/webhook` (mock mode) | None — webhooks disabled | Returns `404` so an unsigned endpoint can never be exploited accidentally |
| `POST /api/payments/verify` (callback) | Customer's JWT **and** server-to-server verification with the payment's own provider | `provider.verify(reference, payment.amount)` — the provider is the authority, not the client |
| Subaccount creation/update | Server-to-server with the provider key | Results stored as provider codes; names taken from provider responses |

### 6.3 Settlement rules enforced before a payment can become `paid`

1. **Known payment & provider attribution.** `payments.provider` must equal the provider whose
   webhook/verify is confirming. A valid Paystack webhook can never settle a Flutterwave payment.
2. **Exact amount.** `event.amountKobo === payment.amount × 100` (Paystack kobo; Flutterwave naira
   converted to kobo with rounding). Any mismatch logs
   `[webhook] ignoring paid event for <ref>: amount or currency mismatch` and leaves the payment
   pending for manual investigation.
3. **Currency.** Must be NGN when the provider supplies it.
4. **Status transitions.** Payment `pending → paid` and booking `COMPLETED → PAID` happen in one
   transaction; booking update is guarded by `WHERE status = 'COMPLETED'`, payment by
   `WHERE status != 'paid'` — so webhook and callback verify can race or replay and still settle
   exactly once.
5. **Failed events.** Only a `pending` payment can move to `failed`; a paid payment is never
   downgraded.
6. **Abandoned references.** Each new `/initiate` retires a stale pending row as `abandoned`
   (providers refuse duplicate references), so a late webhook for a retired reference finds a
   non-pending row and cannot flip a booking paid without a matching live attempt.
7. **Rating requires payment.** Reviews require `paid_at`.

### 6.4 Split-payment security (automatic 90/10)

- The worker's payout account is verified against **every enabled provider's account-resolution
  API** before it is stored; a typo cannot silently send money elsewhere.
- The split charge (Paystack `transaction_charge` kobo / Flutterwave flat naira) is derived from
  the server-side `commission`, never from client input.
- Subaccounts belong to the provider key that created them; stale/foreign subaccount codes are
  rejected by the provider and the API falls back to an **unsplit** charge (logged), so a stale
  code can never cause a payout to the wrong destination — the worst case is manual settlement.
- If a worker changes banks, a new provider subaccount is created (Flutterwave cannot move
  subaccounts); the old one is no longer referenced by `subaccounts` so future splits go to the
  new account only.
- Only a worker can change their own payout account (own JWT, `requireWorker`).
- Bank details never appear in public worker views or search; the owner sees a masked number
  (`toWorkerMe` → `accountNumberMasked`). Raw account numbers are stored in `workers` (owner-private)
  but never echoed back unmasked or logged.

### 6.5 Sensitive data handling around payments

- Provider keys are used only in server-to-server `fetch` calls from `providers/payments.ts`.
- Provider failure logs emit only `HTTP <status> <provider message>` — never keys, headers or
  payload bodies.
- Payment references (`PAY-<seq>`) are non-guessable only in the sense that they are sequential;
  they cannot be used to confirm or alter a payment without the customer's JWT + ownership +
  provider confirmation, so sequentiality is not a security dependency.

---

## 7. Input handling and injection defence

| Vector | Control |
| --- | --- |
| **SQL injection** | Every query uses parameter placeholders (`?` for SQLite, rewritten to `$n` for Postgres in `db/postgres.ts`). No string interpolation of user input into SQL. Filters that choose a WHERE clause use fixed whitelists (`VERIFICATION_STATUSES`, `BOOKING_STATUSES`, etc.) and fail on unknown values. |
| **Mass assignment** | Updates set explicit columns (e.g. `UPDATE workers SET trade_id = ?, bio = ?, …`). Request bodies never map directly onto rows; ids (`user.id`, `worker.id`), roles and prices come from the server side. |
| **JSON body abuse** | `express.json({ limit: "1mb" })`; bad JSON → `400 BAD_REQUEST`; oversized → `413 PAYLOAD_TOO_LARGE`; `bodyOf()` returns `{}` for non-object bodies. |
| **Type confusion** | `str()` returns `""` for non-strings; `Number(...)` validated with `Number.isFinite`; integers checked with `Number.isInteger` (rating); coordinates bounded and rounded to 6 dp; dates/time regex-validated; money minimum ₦500 enforced. |
| **Text bounds** | Description 10–800, bio 10–600, address ≥ 5, review comment ≤ 500, dispute reason ≥ 5 truncated to 1000, reject note 3–300, portfolio capped at 8 items with 60-char labels, name ≥ 2. |
| **Prototype pollution** | Request bodies are read with property access only (no `Object.assign`/spread into objects, no dynamic key writes). |
| **XSS in frontends** | React escapes all rendered text by default; there is **no `dangerouslySetInnerHTML` or `innerHTML`** usage in either frontend. URLs rendered into images/links come from server responses. |
| **Open redirect** | The payment flow redirects only to `authorizationUrl` returned by the API, which is a provider-hosted URL (Paystack/Flutterwave) or the local `/pay/<reference>` mock page; it is never taken from a query parameter. |
| **Path traversal** | Upload filenames are `crypto.randomUUID() + "." + ext`; stored references are parsed with `path.basename` and matched against strict regexes; `/uploads` static serving sets `index: false`, `dotfiles: "ignore"`; private storage is a separate directory/bucket with no HTTP route. |
| **HTTP header injection / host spoofing** | The API never builds URLs from the `Host` header; `PUBLIC_URL` is configured. Proxy trust is exactly one hop (`trust proxy = 1`) so `req.ip` cannot be freely spoofed by clients to bypass rate limits. |

---

## 8. File upload and storage security

### 8.1 Defence in depth on `POST /api/uploads`

1. **Authentication required** (`requireAuth`) — anonymous upload is impossible.
2. **Single file, size cap** — `multer` memory storage, `files: 1`, `fileSize: MAX_UPLOAD_MB`
   (default 3 MB; Vercel body limit 4.5 MB; Supabase bucket `file_size_limit` 5 MB).
3. **Declared MIME allowlist** — `image/jpeg`, `image/png`, `image/webp`, `image/gif`; everything
   else (including SVG and HTML) is rejected before the buffer is examined.
4. **Magic-byte sniffing** — `detectImageType(buffer)` checks JPEG (`FF D8 FF`), PNG
   (`89 50 4E 47 0D 0A 1A 0A`), GIF (`GIF87a`/`GIF89a`) and WEBP (`RIFF…WEBP`). The stored type and
   extension come from the *detected* type, not the client's `Content-Type` — a renamed HTML or
   script file is rejected with `400 UPLOAD_FAILED`.
5. **Purpose gating** — `purpose = "id"` is accepted **only for workers** (`req.user.role ===
   WORKER`); customers can upload only public portfolio-type images. Any other purpose value falls
   back to public storage.
6. **Random names** — `crypto.randomUUID()` + extension from the detected MIME; the client's
   filename is never used.
7. **Storage bucket/type restrictions** — Supabase buckets are created with `allowed_mime_types`
   and `file_size_limit`; the private bucket is not public.

### 8.2 Private ID documents

| Control | Implementation |
| --- | --- |
| Never web-served | Private bucket (`hustla-private`) is not public; local mode stores in `private-uploads/` (sibling of the served `uploads/` directory). No route maps `/private/*`. |
| Single reader | `GET /api/admin/verifications/:id/document` — requires admin JWT; streams bytes with `Content-Type` from the stored extension, `Content-Disposition: inline`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. |
| Read only while PENDING | `hasDocument` is false and `document_ref` is `NULL` after any decision, so the admin endpoint returns 404. |
| Delete on decision | Approve, reject, instant check, demo-approve and resubmission all call `storage.removeRef` on the old document (best-effort; failures are ignored only if the object is already gone). |
| No raw ID number | `idNumber` is passed in-memory to the verification provider and never written to the database, logs or responses. Only `id_type`, `status`, `note` and timestamps remain. |
| Metadata leak control | No EXIF stripping is performed in-browser; ID images are never served publicly, limiting exposure. (EXIF stripping server-side is a roadmap item, §16.) |

### 8.3 Public images

- Portfolio and profile images are public by design and served from `hustla-public` (Supabase
  public URL) or locally at `/uploads/<uuid>.<ext>` with a 7-day cache, `nosniff` on every API
  response and no directory index / dotfiles. Their content type is fixed by the detected signature,
  and the file names are unguessable UUIDs.

---

## 9. Privacy and data protection (NDPA 2023 / GAID 2025)

### 9.1 Data inventory — what is collected, where, why, how long

| Data | Table / store | Purpose | Retention / deletion |
| --- | --- | --- | --- |
| Name, email, phone, role | `users` | Account identity, contact | Kept while the account exists (no self-delete endpoint in v1 — roadmap §16) |
| ID type, verification status, reviewer note | `verifications` | Trust & safety result | Kept as audit trail |
| ID photo | `private-uploads` / `hustla-private` | Human review only | **Deleted on decision** (approve/reject/auto/demo) or on resubmission |
| Raw ID number | Never stored | Only used in-memory for a provider check | Not persisted |
| Trade, bio, area, approximate location, rate, portfolio URLs | `workers` | Public profile & nearby search | Public by design |
| Exact job address, job pin (`lat/lng`), customer phone | `bookings` | Service delivery | Visible to the customer always; to the worker **only after accepting**; to admin for disputes |
| Bank details (bank, account number, resolved name) | `workers` (`account_number`, `subaccounts`) | Payout | Private to owner (masked to owner UI); admin ledger shows only amounts |
| Payment records | `payments` | Financial ledger | Kept |
| Reviews and dispute notes | `reviews`, `bookings` | Trust & safety | Kept |
| OTP challenge | `email_otp_codes` | Login | Deleted on success/expiry; HMAC hash only |
| Waitlist phone | `waitlist` | Pre-launch leads | Kept |
| Logs | Vercel Runtime Logs | Debugging | References/status codes only; no secrets or raw IDs; provider errors include only status + provider message |

### 9.2 PII exposure matrix in API responses

| Field | Public (`search`, `/workers/:id`) | Customer (own booking) | Worker (before accept) | Worker (after accept) | Owner (`/workers/me`) | Admin |
| --- | --- | --- | --- | --- | --- | --- |
| Worker name/trade/area/rating | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Worker phone | ❌ | ✅ on booking | ✅ | ✅ | ✅ (from user) | ✅ |
| Customer name/phone | — | ✅ | ❌ | ✅ | — | ✅ |
| Booking address | — | ✅ | ❌ (`address` hidden) | ✅ | — | ✅ |
| Booking pin `lat/lng` | — | ✅ | ❌ (`null`) | ✅ | — | ✅ |
| Worker bank/account/subaccounts | ❌ | ❌ | ❌ | ❌ | ✅ masked | ❌ (ledger shows amounts only) |
| ID document | ❌ | ❌ | ❌ | ❌ | own submission state only | ✅ pending only |
| Other users' bookings | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (admin list capped) |

Projections are centralised in `services/views.ts` (`toSummary`, `toWorkerProfile`, `toWorkerMe`,
`toBookingView`) so PII gating is defined once and applied systematically.

### 9.3 Transparency

- `frontend/src/app/privacy/page.tsx` publishes the privacy notice (data collected, purpose, ID
  document deletion, worker sees address only after acceptance, no live tracking, card data never
  touches Hustla).
- No background or live location tracking exists; the worker's service area is a profile field,
  and the optional job pin is shared only after acceptance.
- No third-party analytics or trackers are embedded in either frontend.

---

## 10. Rate limiting and abuse prevention

Implemented in [`backend/src/lib/rate-limit.ts`](../backend/src/lib/rate-limit.ts) (sliding-window,
per-key, in-memory process map with pruning at 10 000 keys) and applied in the routes below.

| Endpoint | Limit | Key | Response when exceeded | Rationale |
| --- | --- | --- | --- | --- |
| `POST /api/admin/login` | 10 / 15 min | client IP | `429 TOO_MANY_REQUESTS` + `Retry-After` | Brute-force protection for the single admin account |
| `POST /api/auth/otp/request` | 20 / 15 min | client IP | `429` + `Retry-After` | Protect Brevo 300/day quota and prevent mail-bombing |
| `POST /api/auth/otp/verify` | 30 / 15 min | client IP | `429` + `Retry-After` | Slow distributed guessing across many emails |
| `POST /api/waitlist` | 30 / hour | client IP | `429` + `Retry-After` | Spam protection |
| OTP resend (per email) | 30 s cooldown | email | `429` (only outside dev code) | User-facing resend pacing |
| OTP verify attempts (per email) | 5 attempts, 5-minute expiry | email | `429 TOO_MANY_ATTEMPTS` / `OTP_EXPIRED` | Bounds any single-code brute force |
| Uploads | 3 MB / 1 file per request | — | `UPLOAD_FAILED` | Resource abuse |
| JSON bodies | 1 MB | — | `413 PAYLOAD_TOO_LARGE` | Resource abuse |
| Admin lists | LIMIT 200 / 500 | — | — | Query cost caps |

**Client IP correctness.** `app.set("trust proxy", 1)` makes Express derive `req.ip` from the
single Vercel proxy hop; without it every request would share the proxy's address and the limits
would collapse into a global bucket.

**Honest limitation.** The limiter is **per warm serverless instance**: it stops a single attacker
hammering one instance but is not a distributed quota. A determined attacker rotating across
instances or IPs could get more attempts before being slowed. The primary defence against OTP
brute force remains the per-email 5-attempt cap and 5-minute expiry, which is stored in Postgres
and therefore global. A shared-store limiter (e.g. Upstash Redis) is on the hardening roadmap
(§16) and is the first thing to add when traffic or abuse warrants it.

---

## 11. Transport, browser and hosting hardening

### 11.1 Transport

- All hosting is HTTPS on Vercel (automatic TLS + managed certificates).
- HSTS (`max-age=63072000; includeSubDomains; preload`) is sent by both Next.js apps via
  `next.config.ts` `headers()` with `poweredByHeader: false`.

### 11.2 CORS

- `cors({ origin: config.corsOrigins })` where `corsOrigins` = `FRONTEND_URL`, `ADMIN_URL`, plus
  any `CORS_ORIGINS` entries, de-duplicated with trailing slashes stripped.
- No `credentials: true`: sessions travel in the `Authorization` header, not cookies, so CSRF is
  not applicable to the API.
- Webhooks come from providers' servers (no browser/CORS involvement) and are authenticated by
  signature, not origin.

### 11.3 Security headers

| App | Headers (via `next.config.ts`) |
| --- | --- |
| **frontend (PWA)** | `X-Frame-Options: DENY` · `X-Content-Type-Options: nosniff` · `Referrer-Policy: strict-origin-when-cross-origin` · `Permissions-Policy: camera=(self), microphone=(), geolocation=(self)` · `Strict-Transport-Security` · `poweredByHeader: false` |
| **admin** | Same, with `Referrer-Policy: no-referrer` and `Permissions-Policy: camera=(), microphone=(), geolocation=()` · `poweredByHeader: false` |
| **API** | `X-Content-Type-Options: nosniff` on every response (global middleware) · `x-powered-by` disabled · `/uploads` static served with no index/dotfiles |
| **Supabase Storage** | Buckets enforce allowed MIME types and size limit; public bucket is read-only to the public. |

`X-Frame-Options: DENY` blocks clickjacking of the PWA and admin; `Permissions-Policy` limits
camera/microphone to the frontend itself (geolocation is allowed on the frontend for the
"use my location" search); the admin app disables all three.

### 11.4 Frontend token storage trade-off

The user and admin apps keep their JWTs in `localStorage`. This is simple and works with the
Bearer-header design (no cookies ⇒ no CSRF), but a successful XSS could read the token. Mitigations:

- No `dangerouslySetInnerHTML`/`innerHTML` anywhere; React escapes all user text (descriptions,
  names, reviews, notes).
- No third-party scripts or analytics on either app; dependencies are minimal.
- Security headers above; `X-Frame-Options: DENY`; strict `Referrer-Policy`.
- Admin token expires in 12 h; user session in 30 d and is revocable by deleting/deactivating the
  account in the DB (and by rotating `JWT_SECRET`, which invalidates all sessions at once).
- A strict Content-Security-Policy is a roadmap item (§16) — Next.js inline hydration scripts make
  it non-trivial to roll out without nonces; it is deliberately not half-configured.

### 11.5 Secrets never reach the browser

- Provider keys, service-role key, JWT secret, Brevo key and admin password are read only in
  `backend/src/config.ts` and used only in server-side provider modules.
- The frontends' build-time env vars are limited to `NEXT_PUBLIC_API_MODE`, `NEXT_PUBLIC_API_URL`
  and dev-only hint flags (`NEXT_PUBLIC_DEMO_TOOLS`, `NEXT_PUBLIC_DEMO_HINT`). `GET /api/health`
  reports provider **names** (e.g. `paystack,flutterwave`), never keys.

---

## 12. Secret management

### 12.1 Where secrets live

| Environment | Where | Who can read |
| --- | --- | --- |
| Production | Vercel project Environment Variables (three projects, encrypted at rest) | Account members |
| Local development | `backend/.env` (git-ignored) | The developer |
| GitHub repo | **Only `.env.example` placeholder names** — never values | Public |

### 12.2 Non-negotiable rules (learned the hard way in this project)

1. **Never send a secret to an AI assistant, chat, screenshot, ticket or commit message.** If a
   key is ever typed into a chat or a console transcript, treat it as **exposed** and rotate it in
   the provider dashboard immediately; never reuse the exposed value.
2. **Never paste multi-line secret-handling scripts into a shell.** Save a `.ps1` file with
   notepad and run it with `powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\<name>.ps1"`,
   reading the key with a hidden `Read-Host -AsSecureString` prompt. Typing the key into an echoed
   prompt exposes it on screen.
3. **Never put secrets in `NEXT_PUBLIC_*`** — those are inlined into the browser bundle.
4. **Never commit `backend/.env`**, `.env.local`, or dashboards exports. `.env.example` lists names
   with empty/placeholder values only.
5. **Keep dev, test and live keys separate.** Flutterwave test and live keys and webhook settings
   are distinct; Paystack likewise. Only live keys go into production env.
6. **After any Vercel env change, redeploy** — serverless instances read env at boot.
7. **Memory/notes files** may describe deployment state and env **names** but never values.

### 12.3 Which secret protects what (rotation impact)

| Secret | Used for | Rotating it invalidates / requires |
| --- | --- | --- |
| `JWT_SECRET` | User/signup/admin JWT signing; OTP HMAC | All sessions and pending OTP codes; users log in again |
| `PAYSTACK_SECRET_KEY` | Paystack API + webhook HMAC | Existing Paystack subaccounts (payments fall back to unsplit until workers re-save payout); redeploy |
| `FLUTTERWAVE_SECRET_KEY` | Flutterwave API calls | Existing Flutterwave subaccounts (same fallback); redeploy |
| `FLUTTERWAVE_SECRET_HASH` | Webhook `verif-hash` compare | Must be pasted into the Flutterwave dashboard webhook Secret hash too, else webhooks return 401 |
| `SUPABASE_SERVICE_ROLE_KEY` | DB (via pooler separately) + Storage + private bucket | Redeploy; keys are per project |
| `BREVO_API_KEY` | OTP email sending | OTP delivery fails with 502 until updated |
| `ADMIN_PASSWORD` | Admin login | Old admin sessions remain valid until their 12 h JWT expiry; rotate `JWT_SECRET` too if you want immediate invalidation |
| `DATABASE_URL` password | Postgres | Redeploy |

Step-by-step rotation: see [ARCHITECTURE.md §12.3](ARCHITECTURE.md#123-secret-rotation-runbook-no-secret-values-ever-in-chat-tickets-or-memory).

---

## 13. Configuration safety guards

`loadConfig()` ([`backend/src/config.ts`](../backend/src/config.ts)) throws at boot — refusing to
start the server or handle any request — when production configuration is unsafe:

| Guard | Production behaviour |
| --- | --- |
| `JWT_SECRET` | Missing or < 32 chars → refuse to boot |
| `OTP_DEV_CODE` | Set → refuse to boot (fixed codes only allowed outside production) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Missing `@` or password < 8 chars → refuse to boot |
| `EMAIL_PROVIDER=brevo` | Missing `BREVO_API_KEY` or `EMAIL_FROM` → refuse to boot |
| `PAYMENT_PROVIDER` includes `paystack` | Missing `PAYSTACK_SECRET_KEY` → refuse to boot |
| `PAYMENT_PROVIDER` includes `flutterwave` | Missing `FLUTTERWAVE_SECRET_KEY` or `FLUTTERWAVE_SECRET_HASH` → refuse to boot |
| `PAYMENT_PROVIDER` invalid or `mock` combined with real providers | Refuse to boot |
| `STORAGE_PROVIDER=supabase` | Missing `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` → refuse to boot |
| `ALLOW_DEMO_APPROVE` | Defaults to **false** in production unless explicitly `true` — keep it `false` |
| Numeric env (`MAX_UPLOAD_MB`, OTP settings, `PORT`) | Non-positive/non-numeric → refuse to boot |
| `INT`/`CORS` | `corsOrigins` always includes `FRONTEND_URL`, `ADMIN_URL` and `CORS_ORIGINS`; no wildcard |

`GET /api/health` exposes `providers` names and `demoApprove` (boolean) so operators can confirm
the deployed configuration; it contains no secrets.

> **Operational note (seed data):** on the first boot of an *empty* database the API inserts demo
> workers and demo users (`ada@hustla.test`, `emeka@hustla.test`, `aisha@hustla.test`). Those
> accounts have no password — login requires an OTP to their email — and demo workers without a
> `user_id` cannot be logged in to. They are still visible in search if the production database is
> empty, so the production database should be populated/seeded intentionally rather than relying
> on first-boot demo data.

---

## 14. Error handling and logging hygiene

| Rule | Implementation |
| --- | --- |
| Clients never see internals | `ApiError` → code + message; multer errors → friendly 400; bad JSON → 400; anything else → generic `INTERNAL` 500. Stack traces and SQL stay in server logs. |
| Logs never contain secrets | Provider logs use `HTTP <status> + provider message` only (`payments.ts`); OTP logs only the delivery failure message; boot errors are generic. |
| Logs never contain raw ID numbers or documents | `idNumber` is never logged; documents are streamed, never logged. |
| Logs avoid echoing customer PII unnecessarily | Webhook logs print the payment reference, not customer details; errors are referenced by `METHOD url`. |
| Correlatable tags | `[payments]`, `[webhook]`, `[otp]`, `[error]`, `[boot]` prefixes make Vercel Runtime Logs easy to filter. |
| Rate-limit responses | `429` includes `Retry-After` header and a clear user-facing message. |
| Frontend error display | `errorMessage(err)` maps the API's `{ error: { message } }` to UI copy; raw provider payloads never shown. |

---

## 15. Security verification

### 15.1 Automated checks (in `pnpm smoke` — 48 checks)

The smoke suite runs the real Express app against a throwaway database and fake Paystack /
Flutterwave servers, asserting the security properties below among others:

- **Auth/OTP**: wrong code rejected, code single-use, dev code flow, signup token can't act as a
  session; role checks (customer can't call worker endpoints, can't book as worker, etc.).
- **Authorization**: non-participants get 403 on bookings; wrong-side actions rejected; invalid
  state transitions 409; non-paid booking can't be rated.
- **Uploads**: unauthenticated 401; public portfolio image served with `nosniff`; private ID
  document stored in private dir and **404 over HTTP**; non-image rejected; HTML disguised as
  `image/png` rejected by magic-byte sniffing; customer attempting `purpose=id` → 403.
- **Admin**: admin token required on every admin route; customer/worker tokens rejected by admin
  endpoints and vice versa; ID document only readable while PENDING; approve/reject delete the
  document and 409 on re-decision; admin login rate-limited (10 wrong attempts → 429 even with the
  right password).
- **Payments & webhooks**: missing/bad Paystack signature 401; bad/missing `verif-hash` 401;
  amount mismatch ignored and stays pending; wrong provider webhook can't settle another provider's
  payment; replay idempotent; `/verify` confirms with the provider and rejects wrong amounts;
  mock mode webhook 404; split failure falls back unsplit; subaccount recovery; duplicate
  Flutterwave subaccount reused.
- **Privacy**: worker sees address/phone/pin only after accept; bank details masked and absent
  from public views.

### 15.2 Manual launch checklist (run before each major release / provider change)

- [ ] `GET /api/health` shows expected providers, `demoApprove: false`, storage `supabase`,
      database `postgres`.
- [ ] A test payment on **each** enabled provider lands `PAID` via webhook (close the browser
      before the callback to prove the webhook path) and the worker's bank receives the 90 % split.
- [ ] Worker payout save shows "Auto payout on".
- [ ] Admin login from an unexpected IP is rate-limited after repeated failures.
- [ ] Upload a JPG, PNG, WEBP, GIF as portfolio; upload an HTML file renamed `.png` → rejected.
- [ ] ID document opens in admin only while PENDING and disappears from the bucket after decision.
- [ ] Headers on `https://hustla-app.vercel.app`, `https://hustla-admin-six.vercel.app` and the API
      contain `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (Next apps) / `HSTS`.
- [ ] `ALLOW_DEMO_APPROVE` is unset or `false`; `OTP_DEV_CODE` is unset; `NEXT_PUBLIC_DEMO_HINT`
      and `NEXT_PUBLIC_DEMO_TOOLS` are unset in production.
- [ ] CORS: requests from an unknown origin are refused (no `Access-Control-Allow-Origin` echo).

---

## 16. Known limitations and hardening roadmap

These are known and accepted for the current stage; each has a clear next step.

| # | Limitation | Risk | Next step |
| --- | --- | --- | --- |
| 1 | Rate limiter is per warm serverless instance (in-memory) | Distributed/multi-instance abuse is slower to stop | Shared store (Upstash Redis / Postgres table) with the same `RateLimiter` API |
| 2 | Session tokens in `localStorage`; no CSP | XSS would expose the token | Nonced CSP via Next.js middleware; consider httpOnly cookie sessions with CSRF tokens |
| 3 | Single admin account, no MFA | Password compromise = full back-office | Admin table with roles + TOTP MFA + audit log |
| 4 | No admin audit log table | Hard to attribute operator actions after the fact | `admin_audit_log` table written by admin mutating routes |
| 5 | Refunds are manual (dispute outcome CUSTOMER cancels booking only) | Slow refund, reconciliation risk | Provider refund APIs triggered from dispute resolution + ledger postings |
| 6 | No automated notification emails/SMS for booking state changes | Users rely on the app's auto-refresh | Transactional notifications (Brevo + SMS) with queues |
| 7 | No account self-deletion / data export endpoint | NDPA data-subject requests handled manually | Request flow + soft-delete/anonymisation job |
| 8 | No EXIF stripping on uploaded photos | Public photos may carry GPS metadata | Server-side re-encode/strip on upload |
| 9 | Sequential ids (`b_2045`, `PAY-2045`) | Volume/order disclosure to participants who see their own; not an access-control weakness | Optional public random reference if desired |
| 10 | Demo seed data inserted into an empty database (including in production if never populated) | Demo workers visible in search on a fresh prod DB | Guard seeding to non-production or explicit `SEED_DEMO=true` |
| 11 | `/api/health` reveals provider names and `demoApprove` flag | Minor information disclosure | Restrict to non-sensitive booleans if desired |
| 12 | No per-user login/device management, no token revocation list | A stolen 30-day user token stays valid until expiry or `JWT_SECRET` rotation | `token_version` column checked by `requireAuth` |

---

## 17. Incident response runbooks

### 17.1 A secret leaked (chat, screen share, commit, log)

1. **Assume compromise.** Rotate the secret immediately in the source dashboard (Flutterwave →
   regenerate v3 Secret key; Paystack → roll; Brevo → new API key; Supabase → roll service-role
   key; `JWT_SECRET` → new random 32+ chars; `FLUTTERWAVE_SECRET_HASH` → new random value and paste
   it into the Flutterwave webhook setting).
2. Update the env var in Vercel (Project → Settings → Environment Variables → Edit in place) and
   **Redeploy** the affected project(s).
3. If a payment key rotated: worker subaccounts tied to the old key stop splitting; payments fall
   back to unsplit (logged) — notify workers to re-save payout or have operations re-run payout
   setup. If `JWT_SECRET` rotated: all sessions invalidated; users log in again.
4. Check provider dashboards and Vercel Runtime Logs for unexpected activity since the leak.
5. Never reuse the leaked value; never paste the new value into chat/tickets/screenshots.
6. Record only the fact of rotation and the date (no values) in project notes.

### 17.2 Suspicious admin access or compromise

1. Rotate `ADMIN_PASSWORD` (and `JWT_SECRET` to invalidate the 12 h admin JWT) in Vercel and
   redeploy.
2. Review admin actions that matter — verifications approved/rejected, disputes resolved, workers
   suspended/unsuspended — in the admin app/logs; reverse any improper decision.
3. Review Vercel Runtime Logs for `POST /api/admin/login` bursts (429s indicate attempts).
4. If worker bank details may have been altered, verify `workers.account_number` changes against
   worker confirmation and provider subaccount records (`subaccounts` JSON / provider dashboards).

### 17.3 Compromised user or worker account

1. Identify the account by email/phone in Postgres (admin access).
2. Worker: `PATCH /api/admin/workers/:id { suspended: true }` immediately hides them from search
   and blocks new bookings; review their bookings/payouts; worker re-verifies identity to restore.
3. Customer: delete/disable the user row (removes access; `requireAuth` reloads each request).
   Existing tokens become unusable.
4. If OTP email was intercepted, rotate `JWT_SECRET` (invalidates all sessions) and advise the
   user. Consider provider-side Brevo sender/key review.

### 17.4 Payment fraud or anomaly indicators

| Signal | Where | First response |
| --- | --- | --- |
| `[webhook] ignoring paid event for <ref>: amount or currency mismatch` | Vercel logs | Check provider dashboard for that reference; do not mark paid manually until verified |
| Webhook signature failures (401) spike | Vercel logs / provider delivery logs | Verify `FLUTTERWAVE_SECRET_HASH` matches dashboard and keys match environment; check for key rotation |
| Payment `paid` with no matching booking `PAID` | DB / admin ledger | Should not happen (same transaction); investigate and reconcile |
| Dispute rate on a worker rising | Admin disputes | Review bookings; suspend pending investigation |
| `[payments] split initialisation failed for <ref>` frequent | Logs | Check subaccount health; worker re-save payout; settle unsplit funds manually |

### 17.5 Data subject request (NDPA / GAID)

1. Locate the user by email/phone (`users`), worker by `user_id`, bookings by `customer_id` /
   `worker_id`, verifications by `worker_id`, payments via bookings, reviews and disputes via
   bookings.
2. Export only the requester's own records; redact other users' PII and internal notes.
3. For deletion: remove/anonymise the account and its dependent rows; ID documents are already
   deleted on decision; storage images referenced by the worker can be removed from
   `hustla-public`. Financial records may need to be retained for legal/accounting reasons — retain
   the minimum required and document the basis.
4. Respond within the statutory window and record the request and outcome in operations notes.

---

## Appendix — Security control → code map

| Control | Primary code |
| --- | --- |
| JWT signing/verification (`typ`, HS256 pinning) | `backend/src/lib/jwt.ts` |
| `requireAuth`, `requireAdmin`, `authed` | `backend/src/middleware/auth.ts` |
| Ownership checks (`participantBooking`, `requireWorker`) | `backend/src/services/access.ts` |
| OTP hashing, expiry, attempts, cooldown | `backend/src/routes/auth.ts` |
| Admin constant-time login + rate limit | `backend/src/routes/admin.ts` |
| Per-IP `RateLimiter`, `clientIp` | `backend/src/lib/rate-limit.ts` |
| `trust proxy`, global `nosniff`, static config | `backend/src/app.ts` |
| Webhook HMAC (`x-paystack-signature`) | `backend/src/providers/payments.ts` (Paystack) |
| Webhook hash (`verif-hash`) + constant-time compare | `backend/src/providers/payments.ts` (Flutterwave) |
| Webhook amount/currency/provider checks, idempotency | `backend/src/routes/payments.ts` |
| Price/commission/payout computation | `backend/src/domain/money.ts` |
| Image magic-byte detection, storage refs, private bucket | `backend/src/providers/storage.ts` |
| Upload allowlist, purpose gating, worker-only ID uploads | `backend/src/routes/uploads.ts` |
| PII projections (`toSummary`, `toWorkerProfile`, `toWorkerMe`, `toBookingView`) | `backend/src/services/views.ts` |
| Production config guards | `backend/src/config.ts` |
| Security headers (Next apps) | `frontend/next.config.ts`, `admin/next.config.ts` |
| Security assertions | `backend/src/scripts/smoke.ts` (48 checks) |
