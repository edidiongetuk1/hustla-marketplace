// Local development schema (SQLite via node:sqlite).
// The production PostgreSQL + PostGIS equivalent lives in db/schema.sql.

export const SCHEMA_SQL = `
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
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  trade_id TEXT NOT NULL DEFAULT 'plumber',
  bio TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL DEFAULT 0,
  lng REAL NOT NULL DEFAULT 0,
  rate_from INTEGER NOT NULL DEFAULT 0,
  available INTEGER NOT NULL DEFAULT 1,
  photo_url TEXT,
  avatar_color TEXT NOT NULL,
  portfolio TEXT NOT NULL DEFAULT '[]',
  member_since TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')),
  verification_note TEXT,
  onboarding_complete INTEGER NOT NULL DEFAULT 0,
  jobs_completed_base INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  -- Payout bank account + provider subaccount for automatic split payments (NULL until set up).
  -- subaccount_ref is the provider's extra update handle (Flutterwave's numeric id).
  bank_code TEXT,
  bank_name TEXT,
  account_number TEXT,
  account_name TEXT,
  subaccount_code TEXT,
  subaccount_ref TEXT
);
CREATE INDEX IF NOT EXISTS idx_workers_search ON workers (trade_id, verification_status, onboarding_complete);

-- Verification RESULT only. The raw ID number is never stored anywhere.
-- document_ref points at the uploaded ID photo only while a manual review is pending;
-- the file is deleted and the column cleared as soon as a decision is recorded.
CREATE TABLE IF NOT EXISTS verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  id_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  note TEXT,
  document_ref TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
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
  lat REAL,
  lng REAL,
  scheduled_date TEXT NOT NULL,
  scheduled_time TEXT NOT NULL,
  customer_budget INTEGER,
  agreed_price INTEGER,
  status TEXT NOT NULL CHECK (status IN (
    'REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'PAID', 'RATED', 'DECLINED', 'CANCELLED', 'DISPUTED'
  )),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  accepted_at TEXT,
  started_at TEXT,
  completed_at TEXT,
  paid_at TEXT,
  rated_at TEXT,
  declined_at TEXT,
  cancelled_at TEXT,
  disputed_at TEXT,
  cancel_reason TEXT,
  decline_reason TEXT,
  dispute_reason TEXT,
  payment_reference TEXT,
  -- Dispute review: the status to restore if the worker is favoured, plus the admin outcome.
  status_before_dispute TEXT,
  dispute_outcome TEXT CHECK (dispute_outcome IN ('CUSTOMER', 'WORKER', 'DISMISSED')),
  dispute_note TEXT,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_worker ON bookings (worker_id, created_at);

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
  created_at TEXT NOT NULL,
  UNIQUE (booking_id, direction)
);
CREATE INDEX IF NOT EXISTS idx_reviews_worker ON reviews (worker_id, direction);

-- commission + payout record the 10% split of every payment for settlement.
CREATE TABLE IF NOT EXISTS payments (
  reference TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL,
  commission INTEGER NOT NULL,
  payout INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'abandoned')),
  provider TEXT NOT NULL,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments (booking_id, status);

CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'WORKER')),
  area TEXT,
  trade_id TEXT,
  created_at TEXT NOT NULL
);

-- One active login code per email address. Only an HMAC of the code is kept.
CREATE TABLE IF NOT EXISTS email_otp_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER NOT NULL
);
`;
