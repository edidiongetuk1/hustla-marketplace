import type { Db } from "../db/adapter.js";

// Single monotonic counter shared by users, workers, bookings, payments and reviews,
// mirroring the seeded reference numbers (HST-2041 ... HST-2044). The UPDATE ... RETURNING
// is a single atomic statement so concurrent requests never receive the same sequence.
export async function nextSeq(db: Db): Promise<number> {
  const bump = () =>
    db.get<{ value: number }>("UPDATE counters SET value = value + 1 WHERE name = 'seq' RETURNING value - 1 AS value");
  let row = await bump();
  if (!row) {
    await db.run("INSERT INTO counters (name, value) VALUES ('seq', 2045) ON CONFLICT(name) DO NOTHING");
    row = await bump();
  }
  return Number(row!.value);
}
