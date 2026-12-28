export type Dialect = "sqlite" | "postgres";

// The app talks to both the local SQLite file and a hosted PostgreSQL database
// (e.g. Supabase) through this small async interface. SQL uses `?` placeholders
// for both; the PostgreSQL adapter rewrites them to `$1, $2, ...`.
export interface Db {
  readonly dialect: Dialect;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<void>;
  // Runs `fn` inside a transaction. Every query inside `fn` must go through `tx`.
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  columnNames(table: string): Promise<string[]>;
  close(): Promise<void>;
}
