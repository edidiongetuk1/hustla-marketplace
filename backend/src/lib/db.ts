import type { DatabaseSync } from "node:sqlite";

// Single monotonic counter shared by users, workers, bookings, payments and reviews,
// mirroring the seeded reference numbers (HST-2041 ... HST-2044).
export function nextSeq(db: DatabaseSync): number {
  const row = db.prepare("SELECT value FROM counters WHERE name = 'seq'").get() as { value: number } | undefined;
  if (!row) {
    db.prepare("INSERT INTO counters (name, value) VALUES ('seq', 2046)").run();
    return 2045;
  }
  db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'seq'").run();
  return row.value;
}

export function inTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
