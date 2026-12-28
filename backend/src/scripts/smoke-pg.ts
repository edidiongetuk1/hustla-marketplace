// Runs the full API smoke test against PostgreSQL instead of SQLite. It boots an
// in-process PGlite database and exposes it over the real PostgreSQL wire protocol
// via PGLiteSocketServer, so the pg driver, schema.sql, placeholder rewriting and
// row normalisation are all exercised exactly as they are on hosted Supabase.
// Run with: pnpm smoke:pg
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { runSmoke } from "./smoke.js";

const db = await PGlite.create();
const server = new PGLiteSocketServer({
  db,
  port: 0,
  host: "127.0.0.1",
  maxConnections: 25,
});
await server.start();

const databaseUrl = `postgres://postgres@${server.getServerConn()}/postgres`;
console.log(`PostgreSQL smoke test using in-process PGlite at ${server.getServerConn()}\n`);

try {
  await runSmoke({ databaseUrl });
  await server.stop();
  await db.close();
  process.exit(0);
} catch (error) {
  console.error("\nPOSTGRES SMOKE TEST FAILED:\n", error);
  try {
    await server.stop();
  } catch {
    // ignore
  }
  try {
    await db.close();
  } catch {
    // ignore
  }
  process.exit(1);
}
