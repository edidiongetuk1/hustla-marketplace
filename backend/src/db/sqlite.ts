import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db } from "./adapter.js";

function bindable(params: unknown[]): SQLInputValue[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    return value as SQLInputValue;
  });
}

// Async wrapper around the built-in node:sqlite driver. Every operation is queued
// so a transaction owns the connection until it commits or rolls back, matching the
// atomic behaviour of the previous synchronous code.
export class SqliteDb implements Db {
  readonly dialect = "sqlite" as const;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly sqlite: DatabaseSync) {}

  private enqueue<T>(task: () => T | Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private directGet(sql: string, params: unknown[]): unknown {
    return this.sqlite.prepare(sql).get(...bindable(params));
  }

  private directAll(sql: string, params: unknown[]): unknown[] {
    return this.sqlite.prepare(sql).all(...bindable(params));
  }

  private directRun(sql: string, params: unknown[]): void {
    this.sqlite.prepare(sql).run(...bindable(params));
  }

  private directColumnNames(table: string): string[] {
    const rows = this.sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    return rows.map((row) => row.name);
  }

  get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.enqueue(() => this.directGet(sql, params) as T | undefined);
  }

  all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.enqueue(() => this.directAll(sql, params) as T[]);
  }

  run(sql: string, params: unknown[] = []): Promise<void> {
    return this.enqueue(() => this.directRun(sql, params));
  }

  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      const tx = this.txHandle();
      this.sqlite.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn(tx);
        this.sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        try {
          this.sqlite.exec("ROLLBACK");
        } catch {
          // Transaction already closed.
        }
        throw error;
      }
    });
  }

  columnNames(table: string): Promise<string[]> {
    return this.enqueue(() => this.directColumnNames(table));
  }

  close(): Promise<void> {
    return this.enqueue(() => {
      this.sqlite.close();
    });
  }

  // Runs statements directly on the connection that holds the open transaction.
  private txHandle(): Db {
    const direct = this;
    return {
      dialect: "sqlite",
      async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
        return direct.directGet(sql, params) as T | undefined;
      },
      async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
        return direct.directAll(sql, params) as T[];
      },
      async run(sql: string, params: unknown[] = []): Promise<void> {
        direct.directRun(sql, params);
      },
      async transaction<T>(): Promise<T> {
        throw new Error("Nested transactions are not supported.");
      },
      async columnNames(table: string): Promise<string[]> {
        return direct.directColumnNames(table);
      },
      async close(): Promise<void> {
        // Owned by the outer transaction.
      },
    };
  }
}
