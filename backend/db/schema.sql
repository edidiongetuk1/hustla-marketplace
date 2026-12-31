-- Hustla PostgreSQL schema (PostgreSQL 15+, e.g. Supabase).
--
-- Applied automatically on API startup (and by `pnpm db:setup`). Every statement is
-- idempotent. The local SQLite schema (src/db/schema.ts) has the same tables and
-- column names, and the API runs the same SQL against both databases: the adapter
-- normalises booleans to 0/1, timestamps to ISO strings and JSONB to JSON text.
--
-- Privacy: the raw ID number is never stored anywhere in this schema.
-- `verifications.document_ref` only points at a pending ID photo; the object is
-- deleted and the column cleared once a decision is recorded.

CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'WORKER')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login identity moved from phone to email (v0.6.0). Existing databases get the email
-- column, the unique index and the demo-account emails here; fresh ones already have them.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
UPDATE users SET email = 'ada@hustla.test' WHERE id = 'u_ada' AND email IS NULL;
UPDATE users SET email = 'emeka@hustla.test' WHERE id = 'u_w1' AND email IS NULL;
UPDATE users SET email = 'aisha@hustla.test' WHERE id = 'u_w3' AND email IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (email);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  trade_id TEXT NOT NULL DEFAULT 'plumber',
  bio TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION NOT NULL DEFAULT 0,
  lng DOUBLE PRECISION NOT NULL DEFAULT 0,
  rate_from INTEGER NOT NULL DEFAULT 0,
  available BOOLEAN NOT NULL DEFAULT true,
  photo_url TEXT,
  avatar_color TEXT NOT NULL,
  portfolio JSONB NOT NULL DEFAULT '[]'::jsonb,
  member_since TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')),
  verification_note TEXT,
  onboarding_complete BOOLEAN NOT NULL DEFAULT false,
  jobs_completed_base INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT false
);
-- Payout bank account + provider subaccounts for automatic split payments (v0.8.0).
-- subaccount_code / subaccount_ref were the single-provider columns; v0.11.0 moves them into
-- the subaccounts JSON map (provider name -> { code, ref }) so every enabled provider can
-- hold its own subaccount. The old columns are still added so the one-time backfill below can
-- copy existing values; new code only reads/writes subaccounts.
ALTER TABLE workers ADD COLUMN IF NOT EXISTS bank_code TEXT;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS bank_name TEXT;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS account_number TEXT;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS account_name TEXT;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS subaccount_code TEXT;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS subaccount_ref TEXT;
ALTER TABLE workers ADD COLUMN IF NOT EXISTS subaccounts TEXT;
UPDATE workers SET subaccounts = CASE
  WHEN subaccount_code LIKE 'RS\_%' ESCAPE '\'
    THEN json_build_object('flutterwave', json_build_object('code', subaccount_code, 'ref', subaccount_ref))::text
  WHEN subaccount_code LIKE 'ACCT\_mock\_%' ESCAPE '\'
    THEN json_build_object('mock', json_build_object('code', subaccount_code, 'ref', NULL))::text
  WHEN subaccount_code LIKE 'ACCT\_%' ESCAPE '\'
    THEN json_build_object('paystack', json_build_object('code', subaccount_code, 'ref', NULL))::text
  ELSE NULL END
WHERE subaccounts IS NULL AND subaccount_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_workers_search ON workers (trade_id, verification_status, onboarding_complete);

-- Verification RESULT only. The raw ID number is never stored anywhere.
-- document_ref points at the uploaded ID photo only while a manual review is pending;
-- the object is deleted and the column cleared as soon as a decision is recorded.
CREATE TABLE IF NOT EXISTS verifications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  id_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  note TEXT,
  document_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_verifications_worker ON verifications (worker_id, status);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES users(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  worker_id TEXT NOT NULL REFERENCES workers(id),
  description TEXT NOT NULL,
  area TEXT NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  scheduled_date TEXT NOT NULL,
  scheduled_time TEXT NOT NULL,
  customer_budget INTEGER,
  agreed_price INTEGER,
  status TEXT NOT NULL CHECK (status IN (
    'REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'PAID', 'RATED', 'DECLINED', 'CANCELLED', 'DISPUTED'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  rated_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  disputed_at TIMESTAMPTZ,
  cancel_reason TEXT,
  decline_reason TEXT,
  dispute_reason TEXT,
  payment_reference TEXT,
  -- Dispute review: the status to restore if the worker is favoured, plus the admin outcome.
  status_before_dispute TEXT,
  dispute_outcome TEXT CHECK (dispute_outcome IN ('CUSTOMER', 'WORKER', 'DISMISSED')),
  dispute_note TEXT,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_worker ON bookings (worker_id, created_at DESC);
-- Exact job pin (optional, v0.9.0): set by the customer on the map, shown to the worker only after accept.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  -- NULL for imported historical ratings that predate a booking in this database.
  booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL REFERENCES workers(id),
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL CHECK (direction IN ('CUSTOMER_TO_WORKER', 'WORKER_TO_CUSTOMER')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, direction)
);
CREATE INDEX IF NOT EXISTS idx_reviews_worker ON reviews (worker_id, direction, created_at DESC);

-- commission + payout record the 10% split of every payment for settlement.
CREATE TABLE IF NOT EXISTS payments (
  reference TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL,
  commission INTEGER NOT NULL,
  payout INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'abandoned')),
  provider TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments (booking_id, status);

CREATE TABLE IF NOT EXISTS waitlist (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'WORKER')),
  area TEXT,
  trade_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login codes moved from phone to email (v0.6.0); the old phone-keyed table is retired.
DROP TABLE IF EXISTS otp_codes;

-- One active login code per email address. Only an HMAC of the code is kept.
CREATE TABLE IF NOT EXISTS email_otp_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,   -- unix epoch milliseconds
  attempts INTEGER NOT NULL DEFAULT 0,
  last_sent_at BIGINT NOT NULL  -- unix epoch milliseconds
);
