// Deletes the local SQLite database and uploaded files. The next server start
// recreates the schema and re-seeds the demo dataset.
import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../config.js";

const config = loadConfig();

if (config.databaseUrl) {
  console.error(
    "DATABASE_URL is set, so the API uses a hosted PostgreSQL database. db:reset only clears the local SQLite\n" +
      "database and uploads; unset DATABASE_URL to reset local data."
  );
  process.exit(1);
}

function removeFile(filePath: string): void {
  for (const suffix of ["", "-wal", "-shm"]) {
    const target = `${filePath}${suffix}`;
    if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
      console.log(`removed ${target}`);
    }
  }
}

removeFile(config.databasePath);

const privateDir = path.join(path.dirname(config.uploadDir), "private-uploads");
for (const dir of [config.uploadDir, privateDir]) {
  if (fs.existsSync(dir)) {
    for (const entry of fs.readdirSync(dir)) {
      fs.rmSync(path.join(dir, entry), { force: true });
    }
    console.log(`cleared ${dir}`);
  }
}

console.log("Local data reset. Start the server to re-seed the demo dataset.");
