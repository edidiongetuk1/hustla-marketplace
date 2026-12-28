-- Hustla production schema: PostgreSQL 15+ with PostGIS.
--
-- The local development server runs on SQLite (src/db/schema.ts) with the same
-- tables and column names; this file is the managed-database (Supabase) equivalent
-- to apply when moving off the local store. Differences from the SQLite version:
--   * timestamps are timestamptz (the API serialises them as ISO strings either way)
--   * booleans are real booleans
--   * worker coordinates are stored as geography(Point, 4326) for distance queries
--   * enums are CHECK constraints so the two schemas stay easy to compare
--
-- Privacy: the raw ID number is never stored anywhere in this schema.
-- `verifications.document_ref` only points at a pending ID photo; the object is
-- deleted and the column cleared once a decision is recorded.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'WORKER')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  trade_id TEXT NOT NULL DEFAULT 'plumber',
  bio TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  location geography(Point, 4326),
  rate_from INTEGER NOT NULL DEFAULT 0,
  available BOOLEAN NOT NULL DEFAULT true,
  photo_url TEXT,
  avatar_color TEXT NOT NULL,
  portfolio JSONB NOT NULL DEFAULT '[]'::jsonb,
  member_since DATE NOT NULL DEFAULT CURRENT_DATE,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')),
  verification_note TEXT,
  onboarding_complete BOOLEAN NOT NULL DEFAULT false,
  jobs_completed_base INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT workers_location_present CHECK (location IS NOT NULL) -- enforced once onboarding completes
);

CREATE INDEX IF NOT EXISTS idx_workers_search ON workers (trade_id, verification_status, onboarding_complete);
CREATE INDEX IF NOT EXISTS idx_workers_location ON workers USING GIST (location);

-- Example nearby-worker query (used by GET /api/workers/search):
--   SELECT w.*, ST_Distance(w.location, ST_MakePoint($lng, $lat)::geography) / 1000 AS distance_km
--   FROM workers w
--   WHERE w.trade_id = $trade AND w.verification_status = 'VERIFIED' AND w.onboarding_complete
--   ORDER BY distance_km ASC;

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
  scheduled_date DATE NOT NULL,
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
  -- Dispute review by the admin team. status_before_dispute is restored if the
  -- worker is favoured or the dispute is dismissed; a customer win cancels the booking.
  status_before_dispute TEXT,
  dispute_outcome TEXT CHECK (dispute_outcome IN ('CUSTOMER', 'WORKER', 'DISMISSED')),
  dispute_note TEXT,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_worker ON bookings (worker_id, created_at DESC);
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

-- One active OTP per phone number. Only an HMAC of the code is kept.
CREATE TABLE IF NOT EXISTS otp_codes (
  phone TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,   -- unix epoch milliseconds
  attempts INTEGER NOT NULL DEFAULT 0,
  last_sent_at BIGINT NOT NULL  -- unix epoch milliseconds
);
