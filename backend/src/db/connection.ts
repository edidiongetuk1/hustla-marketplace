import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Config } from "../config.js";
import type { Db } from "./adapter.js";
import { openPostgres } from "./postgres.js";
import { SCHEMA_SQL } from "./schema.js";
import { SqliteDb } from "./sqlite.js";

// Columns added after local databases already existed. `CREATE TABLE IF NOT EXISTS` does not
// touch existing tables, so older SQLite files get these via ALTER TABLE on startup.
const ADDED_COLUMNS: { table: string; column: string; ddl: string }[] = [
  { table: "users", column: "email", ddl: "email TEXT" },
  { table: "workers", column: "suspended", ddl: "suspended INTEGER NOT NULL DEFAULT 0" },
  { table: "bookings", column: "status_before_dispute", ddl: "status_before_dispute TEXT" },
  {
    table: "bookings",
    column: "dispute_outcome",
    ddl: "dispute_outcome TEXT CHECK (dispute_outcome IN ('CUSTOMER', 'WORKER', 'DISMISSED'))",
  },
  { table: "bookings", column: "dispute_note", ddl: "dispute_note TEXT" },
  { table: "bookings", column: "resolved_at", ddl: "resolved_at TIMESTAMPTZ" },
  { table: "workers", column: "bank_code", ddl: "bank_code TEXT" },
  { table: "workers", column: "bank_name", ddl: "bank_name TEXT" },
  { table: "workers", column: "account_number", ddl: "account_number TEXT" },
  { table: "workers", column: "account_name", ddl: "account_name TEXT" },
  { table: "workers", column: "subaccounts", ddl: "subaccounts TEXT" },
  { table: "bookings", column: "lat", ddl: "lat REAL" },
  { table: "bookings", column: "lng", ddl: "lng REAL" },
];

// Login identity moved from phone to email (v0.6.0). Older SQLite files get the demo
// account emails, the unique email index, and lose the retired phone-keyed otp_codes table.
const EMAIL_LOGIN_MIGRATION_SQL = `
UPDATE users SET email = 'ada@hustla.test' WHERE id = 'u_ada' AND email IS NULL;
UPDATE users SET email = 'emeka@hustla.test' WHERE id = 'u_w1' AND email IS NULL;
UPDATE users SET email = 'aisha@hustla.test' WHERE id = 'u_w3' AND email IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (email);
DROP TABLE IF EXISTS otp_codes;
`;

// Single-provider subaccounts moved into the workers.subaccounts JSON map (v0.11.0, multi-provider
// checkout). Older SQLite files still have subaccount_code / subaccount_ref; copy them over once.
const SUBACCOUNTS_MIGRATION_SQL = `
UPDATE workers SET subaccounts = CASE
  WHEN subaccount_code LIKE 'RS\\_%' ESCAPE '\\'
    THEN json_object('flutterwave', json_object('code', subaccount_code, 'ref', subaccount_ref))
  WHEN subaccount_code LIKE 'ACCT\\_mock\\_%' ESCAPE '\\'
    THEN json_object('mock', json_object('code', subaccount_code, 'ref', NULL))
  WHEN subaccount_code LIKE 'ACCT\\_%' ESCAPE '\\'
    THEN json_object('paystack', json_object('code', subaccount_code, 'ref', NULL))
  ELSE NULL END
WHERE subaccounts IS NULL AND subaccount_code IS NOT NULL;
`;

function applyColumnMigrations(db: DatabaseSync): void {
  for (const { table, column, ddl } of ADDED_COLUMNS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!columns.some((existing) => existing.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl};`);
    }
  }
  db.exec(EMAIL_LOGIN_MIGRATION_SQL);
  const workerColumns = db.prepare("PRAGMA table_info(workers)").all() as { name: string }[];
  if (workerColumns.some((existing) => existing.name === "subaccount_code")) {
    db.exec(SUBACCOUNTS_MIGRATION_SQL);
  }
}

export function openSqlite(databasePath: string): SqliteDb {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (databasePath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");
  }
  db.exec(SCHEMA_SQL);
  applyColumnMigrations(db);
  return new SqliteDb(db);
}

// DATABASE_URL (PostgreSQL, e.g. Supabase) wins when set; otherwise the local SQLite file.
export async function openDatabase(config: Config): Promise<Db> {
  if (config.databaseUrl) {
    const schemaSql = fs.readFileSync(path.join(config.backendRoot, "db", "schema.sql"), "utf8");
    return openPostgres(config.databaseUrl, schemaSql);
  }
  return openSqlite(config.databasePath);
}
