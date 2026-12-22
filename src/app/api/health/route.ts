import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { diskUsage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** For uptime monitoring (PRD: alert if the site or the backup fails). Reveals no data. 503 when something needs attention. */
export async function GET() {
  const checks: Record<string, string> = {};
  try {
    await (await getDb()).execute(sql`select 1`);
    checks.database = "ok";
  } catch {
    checks.database = "down";
  }
  try {
    const d = await diskUsage();
    checks.disk = d.usedPercent >= 90 ? "critical" : d.usedPercent >= 80 ? "warning" : "ok";
  } catch {
    checks.disk = "unknown";
  }
  try {
    const s = JSON.parse(await readFile(process.env.BACKUP_STATUS_FILE ?? path.join(process.cwd(), ".data", "backup-status.json"), "utf8")) as { lastRunAt?: string; result?: string };
    const age = s.lastRunAt ? Date.now() - new Date(s.lastRunAt).getTime() : Infinity;
    checks.backup = s.result === "ok" && age < 36 * 3600_000 ? "ok" : "stale";
  } catch {
    checks.backup = "none";
  }
  const bad = checks.database !== "ok" || checks.disk === "critical" || checks.backup === "stale";
  return Response.json({ status: bad ? "attention" : "ok", checks }, { status: bad ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
