import "server-only";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { RequestMeta } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";

const HOUR = 60 * 60 * 1000;
const GUESS_WINDOW = 15 * 60 * 1000;
const GUESS_MAX = 12;

/**
 * Who counts as "the same client" for per-IP limits. Without a trusted proxy header the IP is null, so the browser's
 * user agent stands in (development only: in production TRUST_PROXY=1 gives a real IP).
 */
function clientCond(meta: RequestMeta) {
  return meta.ip ? eq(schema.uploadLog.ip, meta.ip) : and(isNull(schema.uploadLog.ip), eq(schema.uploadLog.userAgent, meta.userAgent ?? ""));
}

export async function logUpload(opts: {
  meta: RequestMeta;
  kind: "usn_check" | "upload_start" | "file" | "question";
  requestId: string | null;
  usn?: string | null;
  actorUserId?: string | null;
  fileName: string;
  sizeBytes?: number | null;
  result: "accepted" | "rejected";
  reason?: string;
}) {
  const db = await getDb();
  await db.insert(schema.uploadLog).values({
    actorUserId: opts.actorUserId ?? null,
    usn: opts.usn ?? null,
    requestId: opts.requestId,
    kind: opts.kind,
    fileName: opts.fileName.slice(0, 200),
    sizeBytes: opts.sizeBytes ?? null,
    result: opts.result,
    reason: opts.reason?.slice(0, 300),
    ip: opts.meta.ip,
    userAgent: opts.meta.userAgent,
    deviceType: opts.meta.deviceType,
  });
}

/** Too many wrong USN tries from one client? (Stops someone listing which USNs are enrolled.) */
export async function guessLimited(meta: RequestMeta): Promise<boolean> {
  const db = await getDb();
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.uploadLog)
    .where(
      and(
        eq(schema.uploadLog.kind, "usn_check"),
        eq(schema.uploadLog.result, "rejected"),
        gt(schema.uploadLog.at, new Date(Date.now() - GUESS_WINDOW)),
        clientCond(meta),
      ),
    );
  return (r?.n ?? 0) >= GUESS_MAX;
}

/** PRD security: 10 uploads per USN per request per hour, 60 per IP per hour. Returns a message when over a limit. */
export async function uploadLimited(opts: { meta: RequestMeta; requestId: string; usn: string }): Promise<string | null> {
  const db = await getDb();
  const [perUsn, perIp] = await Promise.all([getSetting("upload.perUsnPerHour"), getSetting("upload.perIpPerHour")]);
  const since = new Date(Date.now() - HOUR);
  const [u] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.uploadLog)
    .where(
      and(
        eq(schema.uploadLog.kind, "upload_start"),
        eq(schema.uploadLog.result, "accepted"),
        eq(schema.uploadLog.requestId, opts.requestId),
        eq(schema.uploadLog.usn, opts.usn),
        gt(schema.uploadLog.at, since),
      ),
    );
  if ((u?.n ?? 0) >= perUsn) return `You have reached the limit of ${perUsn} uploads in one hour for this submission. Please try again later.`;
  const [i] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.uploadLog)
    .where(
      and(
        eq(schema.uploadLog.kind, "upload_start"),
        eq(schema.uploadLog.result, "accepted"),
        gt(schema.uploadLog.at, since),
        or(clientCond(opts.meta)),
      ),
    );
  if ((i?.n ?? 0) >= perIp) return "Too many uploads from this network in the last hour. Please wait a while and try again.";
  return null;
}
