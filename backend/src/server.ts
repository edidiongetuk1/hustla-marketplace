import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const { app, ctx } = await createApp(config);

const server = app.listen(config.port, () => {
  console.log(`Hustla API listening on http://localhost:${config.port}`);
  console.log(`  env=${config.nodeEnv}  db=${ctx.db.dialect}${config.databaseUrl ? " (DATABASE_URL)" : ` (${config.databasePath})`}  storage=${ctx.storage.name}`);
  console.log(
    `  email=${ctx.email.name}  idVerification=${ctx.idVerification.name}  payments=${ctx.payments.label()}  demoApprove=${config.allowDemoApprove}`
  );
  if (config.otp.devCode) {
    console.log(`  OTP dev code: ${config.otp.devCode} (any email address accepts it)`);
  }
});

function shutdown(signal: string): void {
  console.log(`\n${signal} received — shutting down.`);
  server.close(async () => {
    try {
      await ctx.db.close();
    } catch {
      // already closed
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
