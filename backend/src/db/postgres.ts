import pg from "pg";
import type { Db } from "./adapter.js";

const { Pool, types } = pg;

// COUNT/SUM return int8 (OID 20) and AVG returns numeric (OID 1700). Postgres sends
// both as strings; the API contract expects numbers.
types.setTypeParser(20, (value) => Number(value));
types.setTypeParser(1700, (value) => Number(value));

const placeholderCache = new Map<string, string>();

// Rewrites `?` placeholders to `$1, $2, ...` while leaving quoted strings alone.
export function toPgPlaceholders(sql: string): string {
  const cached = placeholderCache.get(sql);
  if (cached !== undefined) return cached;
  let out = "";
  let index = 1;
  let inSingle = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingle = !inSingle;
      }
    } else if (ch === "?" && !inSingle) {
      out += `$${index}`;
      index += 1;
    } else {
      out += ch;
    }
  }
  placeholderCache.set(sql, out);
  return out;
}

// Rows come back with native booleans, Date objects and parsed JSONB. The API was
// built against SQLite rows (0/1 flags, ISO strings, JSON text), so normalise here
// and every service/view/report keeps working unchanged on both databases.
function normalizeRow(row: Record<string, unknown>): Record<string, unknown> {
  for (const key of Object.keys(row)) {
    const value = row[key];
    if (typeof value === "boolean") {
      row[key] = value ? 1 : 0;
    } else if (value instanceof Date) {
      row[key] = value.toISOString();
    } else if (value !== null && typeof value === "object" && !Buffer.isBuffer(value)) {
      row[key] = JSON.stringify(value);
    }
  }
  return row;
}

interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

class PgTx implements Db {
  readonly dialect = "postgres" as const;

  constructor(private readonly client: Queryable) {}

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const result = await this.client.query(toPgPlaceholders(sql), params);
    const row = result.rows[0];
    return row ? (normalizeRow(row) as T) : undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.client.query(toPgPlaceholders(sql), params);
    return result.rows.map((row) => normalizeRow(row) as T);
  }

  async run(sql: string, params: unknown[] = []): Promise<void> {
    await this.client.query(toPgPlaceholders(sql), params);
  }

  async transaction<T>(): Promise<T> {
    throw new Error("Nested transactions are not supported.");
  }

  async columnNames(table: string): Promise<string[]> {
    const result = await this.client.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position",
      [table]
    );
    return result.rows.map((row) => String(row.column_name));
  }

  async close(): Promise<void> {
    // Owned by the outer transaction.
  }
}

export class PgDb implements Db {
  readonly dialect = "postgres" as const;

  constructor(private readonly pool: pg.Pool) {}

  private get queryable(): Queryable {
    return this.pool as unknown as Queryable;
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const result = await this.queryable.query(toPgPlaceholders(sql), params);
    const row = result.rows[0];
    return row ? (normalizeRow(row) as T) : undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.queryable.query(toPgPlaceholders(sql), params);
    return result.rows.map((row) => normalizeRow(row) as T);
  }

  async run(sql: string, params: unknown[] = []): Promise<void> {
    await this.queryable.query(toPgPlaceholders(sql), params);
  }

  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(new PgTx(client as unknown as Queryable));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Connection already gone.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async columnNames(table: string): Promise<string[]> {
    return new PgTx(this.queryable).columnNames(table);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

function poolConfig(databaseUrl: string): pg.PoolConfig {
  const parsed = new URL(databaseUrl);
  const isLocal = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname);
  const sslmode = parsed.searchParams.get("sslmode");
  const config: pg.PoolConfig = {
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
  // Supabase (and most hosted Postgres) requires TLS with its own certificate chain.
  if (!isLocal && sslmode !== "disable") config.ssl = { rejectUnauthorized: false };
  return config;
}

// Creates the pool and applies the idempotent schema before returning.
export async function openPostgres(databaseUrl: string, schemaSql: string): Promise<PgDb> {
  const pool = new Pool(poolConfig(databaseUrl));
  pool.on("error", (error) => {
    console.error("[db] idle PostgreSQL client error:", error.message);
  });
  try {
    await pool.query(schemaSql);
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
  return new PgDb(pool);
}
