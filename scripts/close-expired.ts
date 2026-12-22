/**
 * Cron job: close submission requests past their deadline (late policy "block"), and remove partial uploads nobody has
 * touched for 24 hours. Safe to run every minute. Run it with the same environment as the app:
 *   npx tsx --conditions react-server scripts/close-expired.ts
 * Stop the dev server first when the local PGlite database is in use (one process can open it at a time).
 */
import { cleanStaleUploads } from "../src/lib/classroom/uploads";
import { closeExpiredRequests } from "../src/lib/classroom/queries";

async function main() {
  const closed = await closeExpiredRequests();
  const stale = await cleanStaleUploads();
  console.log(`close-expired: closed ${closed} request${closed === 1 ? "" : "s"}, removed ${stale} stale partial upload${stale === 1 ? "" : "s"}.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
