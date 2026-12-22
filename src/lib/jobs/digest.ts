import "server-only";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appUrl, sendMail } from "@/lib/mailer";

/** NOT-2: one email per staff member listing new submissions in the last `hours` on their open requests. */
export async function sendStaffDigest(hours = 24, now = new Date()): Promise<number> {
  const db = await getDb();
  const since = new Date(now.getTime() - hours * 3600_000);
  const rows = await db
    .select({
      staffId: schema.submissionRequests.staffId,
      requestId: schema.submissionRequests.id,
      title: schema.submissionRequests.title,
      code: schema.submissionRequests.code,
      usn: schema.submissions.usn,
      isLate: schema.submissions.isLate,
    })
    .from(schema.submissions)
    .innerJoin(schema.submissionRequests, eq(schema.submissionRequests.id, schema.submissions.requestId))
    .where(and(gt(schema.submissions.receivedAt, since), eq(schema.submissionRequests.status, "open")))
    .orderBy(desc(schema.submissions.receivedAt));
  if (!rows.length) return 0;

  const byStaff = new Map<string, typeof rows>();
  for (const r of rows) byStaff.set(r.staffId, [...(byStaff.get(r.staffId) ?? []), r]);
  const users = await db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name })
    .from(schema.users)
    .where(and(inArray(schema.users.id, [...byStaff.keys()]), eq(schema.users.status, "active")));

  let sent = 0;
  for (const u of users) {
    const mine = byStaff.get(u.id)!;
    const byReq = new Map<string, { title: string; code: string; usns: Set<string>; late: number }>();
    for (const r of mine) {
      const e = byReq.get(r.requestId) ?? { title: r.title, code: r.code, usns: new Set<string>(), late: 0 };
      e.usns.add(r.usn);
      if (r.isLate) e.late++;
      byReq.set(r.requestId, e);
    }
    const lines = [...byReq.entries()].map(
      ([id, e]) => `- ${e.title} (${e.code}): ${e.usns.size} ${e.usns.size === 1 ? "student" : "students"} submitted${e.late ? `, ${e.late} late` : ""}\n  ${appUrl()}/dashboard/staff/requests/${id}`,
    );
    const res = await sendMail({ to: u.email, subject: "New submissions on your requests", text: [`Hello ${u.name},`, "", `In the last ${hours} hours:`, ...lines].join("\n") }).catch(() => null);
    if (res?.ok) sent++;
  }
  return sent;
}
