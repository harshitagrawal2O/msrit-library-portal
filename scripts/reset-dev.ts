/** Delete the local PGlite database and uploaded files so you start clean. Development only. */
import fs from "node:fs";
import path from "node:path";

if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL) {
  console.error("Refusing to run: this deletes local development data only (no DATABASE_URL, not production).");
  process.exit(1);
}
// PGLITE_DIR and LIBRARY_DATA_DIR (when set) name a separate copy to reset; otherwise the default .data folder goes.
const custom = process.env.PGLITE_DIR || process.env.LIBRARY_DATA_DIR;
const targets = custom
  ? [process.env.PGLITE_DIR, process.env.LIBRARY_DATA_DIR].filter((x): x is string => !!x).map((x) => path.resolve(x))
  : [path.join(process.cwd(), ".data")];
for (const t of targets) fs.rmSync(t, { recursive: true, force: true });
console.log(`Removed ${targets.join(", ")} (database, uploads, outbox). Run npm run db:seed for demo data.`);
