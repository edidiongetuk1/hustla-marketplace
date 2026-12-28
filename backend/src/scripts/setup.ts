// Prepares the configured database and storage for the API:
//  - DATABASE_URL set  -> applies db/schema.sql to that PostgreSQL database (e.g. Supabase)
//  - otherwise         -> creates the local SQLite file + tables
//  - STORAGE_PROVIDER=supabase -> creates the public/private Storage buckets if missing
// Safe to run repeatedly; every step is idempotent.
import { loadConfig } from "../config.js";
import { openDatabase } from "../db/connection.js";
import { createStorage } from "../providers/storage.js";

const config = loadConfig();

const db = await openDatabase(config);
console.log(
  db.dialect === "postgres"
    ? "Database ready: PostgreSQL schema applied (DATABASE_URL)."
    : `Database ready: local SQLite at ${config.databasePath}.`
);
await db.close();

const storage = createStorage(config);
await storage.ensure();
console.log(
  storage.name === "supabase"
    ? `Storage ready: Supabase buckets "${config.storage.publicBucket}" (public) and "${config.storage.privateBucket}" (private).`
    : `Storage ready: local folders under ${config.uploadDir}.`
);
