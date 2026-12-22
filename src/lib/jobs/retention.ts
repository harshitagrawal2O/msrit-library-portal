import "server-only";
import { rm } from "node:fs/promises";
import { and, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { resolveStored } from "@/lib/storage";
import { academicYearOf, getSetting } from "@/lib/settings";
import { appUrl, sendMail } from "@/lib/mailer";

const DAY = 24 * 60 * 60 * 1000;
const startYear = (ay: string) => Number(ay.slice(0, 4));
/** An academic year runs June to May. Student work of "2024-25" ends on 1 June 2025. */
const yearEnd = (ay: string) => new Date(Date.UTC(startYear(ay) + 1, 5, 1));

async function removeStored(rel: string) {
  try {
    await rm(resolveStored(rel), { force: true });
  } catch {
    // path outside the data folder or already gone: nothing to remove
  }
}

/** Site pages and site media deleted more than 30 days ago are purged (PRD retention table). */
export async function purgeDeletedSite(now = new Date()): Promise<{ pages: number; media: number }> {
  const db = await getDb();
  const cutoff = new Date(now.getTime() - 30 * DAY);
  const oldPages = await db.select({ id: schema.pages.id }).from(schema.pages).where(and(isNotNull(schema.pages.deletedAt), lt(schema.pages.deletedAt, cutoff)));
  if (oldPages.length) {
    const ids = oldPages.map((p) => p.id);
    await db.update(schema.pages).set({ publishedVersionId: null }).where(inArray(schema.pages.id, ids));
    await db.delete(schema.sections).where(inArray(schema.sections.pageId, ids));
    await db.delete(schema.pageVersions).where(inArray(schema.pageVersions.pageId, ids));
    await db.delete(schema.pages).where(inArray(schema.pages.id, ids));
  }
  const oldMedia = await db
    .select()
    .from(schema.mediaFiles)
    .where(and(eq(schema.mediaFiles.kind, "site"), isNotNull(schema.mediaFiles.deletedAt), lt(schema.mediaFiles.deletedAt, cutoff)));
  for (const m of oldMedia) {
    await removeStored(m.storedPath);
    await db.delete(schema.mediaFiles).where(eq(schema.mediaFiles.id, m.id));
  }
  if (oldPages.length || oldMedia.length) {
    await audit({ actor: { name: "system" }, action: "retention.purge_site", details: { pages: oldPages.length, media: oldMedia.length } });
  }
  return { pages: oldPages.length, media: oldMedia.length };
}

/** Audit and upload logs older than 3 years. The only place that deletes audit rows. */
export async function purgeOldLogs(now = new Date()): Promise<{ audit: number; uploads: number }> {
  const db = await getDb();
  const cutoff = new Date(now.getTime() - 3 * 365 * DAY);
  const a = await db.delete(schema.auditLog).where(lt(schema.auditLog.at, cutoff)).returning({ id: schema.auditLog.id });
  const u = await db.delete(schema.uploadLog).where(lt(schema.uploadLog.at, cutoff)).returning({ id: schema.uploadLog.id });
  if (a.length || u.length) await audit({ actor: { name: "system" }, action: "retention.purge_logs", details: { audit: a.length, uploads: u.length } });
  return { audit: a.length, uploads: u.length };
}

type Due = { id: string; code: string; title: string; academicYear: string; purgeOn: Date };

/** Closed requests whose retention ended (purgeOn <= now) or ends within `withinDays`. Student work copied into a pack lives on as a copy. */
export async function requestsDueForPurge(now = new Date(), withinDays = 0): Promise<Due[]> {
  const years = await getSetting("retention.submissionYears");
  const db = await getDb();
  const rows = await db
    .select({ id: schema.submissionRequests.id, code: schema.submissionRequests.code, title: schema.submissionRequests.title, academicYear: schema.submissionRequests.academicYear })
    .from(schema.submissionRequests)
    .where(eq(schema.submissionRequests.status, "closed"));
  return rows
    .map((r) => {
      const end = yearEnd(r.academicYear);
      const purgeOn = new Date(Date.UTC(end.getUTCFullYear() + years, end.getUTCMonth(), end.getUTCDate()));
      return { ...r, purgeOn };
    })
    .filter((r) => r.purgeOn.getTime() <= now.getTime() + withinDays * DAY);
}

/** Delete one request's student files, database rows and question files. Course pack copies are separate rows and stay. */
export async function purgeRequest(requestId: string): Promise<void> {
  const db = await getDb();
  const subs = await db.select({ id: schema.submissions.id }).from(schema.submissions).where(eq(schema.submissions.requestId, requestId));
  const subIds = subs.map((s) => s.id);
  const subFiles = subIds.length ? await db.select().from(schema.submissionFiles).where(inArray(schema.submissionFiles.submissionId, subIds)) : [];
  const qFiles = await db.select().from(schema.questionFiles).where(eq(schema.questionFiles.requestId, requestId));
  const mediaIds = [...subFiles.map((f) => f.mediaFileId), ...qFiles.map((f) => f.mediaFileId)];
  const media = mediaIds.length ? await db.select().from(schema.mediaFiles).where(inArray(schema.mediaFiles.id, mediaIds)) : [];
  for (const m of media) await removeStored(m.storedPath);
  if (subIds.length) await db.delete(schema.submissionFiles).where(inArray(schema.submissionFiles.submissionId, subIds));
  await db.delete(schema.questionFiles).where(eq(schema.questionFiles.requestId, requestId));
  await db.delete(schema.submissions).where(eq(schema.submissions.requestId, requestId));
  await db.delete(schema.enrollments).where(eq(schema.enrollments.requestId, requestId));
  if (mediaIds.length) await db.delete(schema.mediaFiles).where(inArray(schema.mediaFiles.id, mediaIds));
  await db.delete(schema.uploadLog).where(eq(schema.uploadLog.requestId, requestId));
  await db.delete(schema.submissionRequests).where(eq(schema.submissionRequests.id, requestId));
}

export async function purgeExpiredSubmissions(now = new Date()): Promise<number> {
  const due = await requestsDueForPurge(now, 0);
  for (const r of due) {
    await purgeRequest(r.id);
    await audit({ actor: { name: "system" }, action: "retention.purge_request", targetType: "submission_request", targetId: r.id, details: { code: r.code, title: r.title, academicYear: r.academicYear } });
  }
  return due.length;
}

/** One email to the librarian(s) listing requests that will be purged within 30 days. Returns how many are listed. */
export async function warnLibrarianAboutPurge(now = new Date()): Promise<number> {
  const upcoming = (await requestsDueForPurge(now, 30)).filter((r) => r.purgeOn.getTime() > now.getTime());
  if (!upcoming.length) return 0;
  const db = await getDb();
  const librarians = await db
    .select({ email: schema.users.email, name: schema.users.name })
    .from(schema.users)
    .where(and(eq(schema.users.role, "librarian"), eq(schema.users.status, "active")));
  const lines = upcoming.map((r) => `- ${r.title} (${r.code}, ${r.academicYear}): deleted on ${r.purgeOn.toISOString().slice(0, 10)}`);
  for (const l of librarians) {
    await sendMail({
      to: l.email,
      subject: `Student submissions will be deleted within 30 days (${upcoming.length})`,
      text: [
        `Hello ${l.name},`,
        "",
        "These submission requests have reached the end of the retention period and will be deleted automatically:",
        ...lines,
        "",
        `Download what you need from the archive first: ${appUrl()}/dashboard/librarian/archive`,
        "Anything you added to a course pack is copied and will stay.",
      ].join("\n"),
    }).catch(() => undefined);
  }
  return upcoming.length;
}

export { academicYearOf };
