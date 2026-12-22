/**
 * Background jobs. Safe to run every few minutes (Compose runs it in a loop; or use cron):
 *   npx tsx --conditions react-server scripts/worker.ts
 * Every run: close requests past their deadline and clear stale partial uploads.
 * Once a day: purge expired data, warn the librarian 30 days ahead, send the staff digest.
 * "Once a day" is tracked in worker-state.json next to the data folder.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataRoot } from "../src/lib/storage";
import { closeExpiredRequests } from "../src/lib/classroom/queries";
import { cleanStaleUploads } from "../src/lib/classroom/uploads";
import { sendStaffDigest } from "../src/lib/jobs/digest";
import { sendKeyRotationReminder } from "../src/lib/jobs/sathne-key";
import { purgeDeletedSite, purgeExpiredSubmissions, purgeOldLogs, warnLibrarianAboutPurge } from "../src/lib/jobs/retention";

const STATE = path.join(dataRoot(), ".worker-state.json");
const DAY = 24 * 3600_000;

async function readState(): Promise<Record<string, number>> {
  try {
    return JSON.parse(await readFile(STATE, "utf8"));
  } catch {
    return {};
  }
}

async function main() {
  const now = Date.now();
  const closed = await closeExpiredRequests();
  const stale = await cleanStaleUploads();
  console.log(`closed ${closed} request(s), removed ${stale} stale upload(s)`);

  const state = await readState();
  if (now - (state.daily ?? 0) >= DAY) {
    const site = await purgeDeletedSite();
    const logs = await purgeOldLogs();
    const purged = await purgeExpiredSubmissions();
    const warned = await warnLibrarianAboutPurge();
    console.log(`daily: purged ${site.pages} page(s), ${site.media} media, ${logs.audit} audit row(s), ${purged} request(s); ${warned} request(s) in the 30-day warning`);
    state.daily = now;
  }
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(now)));
  if (hour >= 18 && now - (state.digest ?? 0) >= 20 * 3600_000) {
    const sent = await sendStaffDigest(24);
    console.log(`digest: ${sent} email(s)`);
    state.digest = now;
  }
  const keyReminders = await sendKeyRotationReminder();
  if (keyReminders) console.log(`sathne key reminder: ${keyReminders} email(s)`);
  await mkdir(path.dirname(STATE), { recursive: true });
  await writeFile(STATE, JSON.stringify(state));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
