import "server-only";
import { and, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import type { Actor } from "@/lib/permissions";
import { deviceTypeOf } from "@/lib/request-meta";
import { submissionDownloadName } from "./config";

export type RequestRow = typeof schema.submissionRequests.$inferSelect;
export type RequestFull = {
  req: RequestRow;
  subject: { id: string; name: string; code: string; semester: number; departmentId: string };
  dept: { id: string; code: string; name: string };
  staff: { id: string; name: string };
};

const fullSelect = {
  req: schema.submissionRequests,
  subject: {
    id: schema.subjects.id,
    name: schema.subjects.name,
    code: schema.subjects.code,
    semester: schema.subjects.semester,
    departmentId: schema.subjects.departmentId,
  },
  dept: { id: schema.departments.id, code: schema.departments.code, name: schema.departments.name },
  staff: { id: schema.users.id, name: schema.users.name },
};

function baseQuery(db: Awaited<ReturnType<typeof getDb>>) {
  return db
    .select(fullSelect)
    .from(schema.submissionRequests)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.submissionRequests.subjectId))
    .innerJoin(schema.departments, eq(schema.departments.id, schema.subjects.departmentId))
    .innerJoin(schema.users, eq(schema.users.id, schema.submissionRequests.staffId));
}

export async function getRequestById(id: string): Promise<RequestFull | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [row] = await baseQuery(db)
    .where(and(eq(schema.submissionRequests.id, id), isNull(schema.submissionRequests.deletedAt)))
    .limit(1);
  return row ? closeIfExpired(row) : null;
}

export async function getRequestByCode(code: string): Promise<RequestFull | null> {
  if (!/^[A-Za-z0-9]{6,12}$/.test(code)) return null;
  const db = await getDb();
  const [row] = await baseQuery(db)
    .where(and(eq(schema.submissionRequests.code, code.toUpperCase()), isNull(schema.submissionRequests.deletedAt)))
    .limit(1);
  return row ? closeIfExpired(row) : null;
}

/**
 * Lazy auto-close (STU-6 / CLS-6): an open request whose deadline has passed and whose late policy is "block" is closed.
 * With "accept_late" the request stays open (late uploads are marked Late) until the staff member closes it.
 */
export async function closeIfExpired(full: RequestFull): Promise<RequestFull> {
  const { req } = full;
  if (req.status !== "open" || req.latePolicy !== "block" || req.dueAt.getTime() > Date.now()) return full;
  const db = await getDb();
  const closedAt = new Date();
  const [row] = await db
    .update(schema.submissionRequests)
    .set({ status: "closed", closedAt, closedReason: "deadline" })
    .where(and(eq(schema.submissionRequests.id, req.id), eq(schema.submissionRequests.status, "open")))
    .returning();
  if (row) {
    await audit({
      actor: { name: "System" },
      action: "request.close",
      targetType: "submission_request",
      targetId: req.id,
      departmentId: full.dept.id,
      details: { reason: "deadline", code: req.code },
    });
    return { ...full, req: row };
  }
  return { ...full, req: { ...req, status: "closed", closedAt, closedReason: "deadline" } };
}

/** For the cron script: close every open "block" request past its deadline. Returns how many were closed. */
export async function closeExpiredRequests(): Promise<number> {
  const db = await getDb();
  const due = await db
    .select({ id: schema.submissionRequests.id })
    .from(schema.submissionRequests)
    .where(
      and(
        eq(schema.submissionRequests.status, "open"),
        eq(schema.submissionRequests.latePolicy, "block"),
        lte(schema.submissionRequests.dueAt, new Date()),
        isNull(schema.submissionRequests.deletedAt),
      ),
    );
  let n = 0;
  for (const r of due) {
    const full = await getRequestById(r.id); // closes it lazily
    if (full && full.req.status === "closed") n++;
  }
  return n;
}

export type RequestListItem = {
  id: string;
  code: string;
  title: string;
  status: "open" | "closed";
  closedReason: "manual" | "deadline" | null;
  dueAt: Date;
  latePolicy: "block" | "accept_late";
  subject: { name: string; code: string };
  dept: { code: string };
  staffName: string;
  enrolled: number;
  submitted: number;
  lateCount: number;
};

async function withCounts(rows: RequestFull[]): Promise<RequestListItem[]> {
  if (!rows.length) return [];
  const db = await getDb();
  const ids = rows.map((r) => r.req.id);
  const enr = await db
    .select({ id: schema.enrollments.requestId, n: sql<number>`count(*)::int` })
    .from(schema.enrollments)
    .where(inArray(schema.enrollments.requestId, ids))
    .groupBy(schema.enrollments.requestId);
  const sub = await db
    .select({
      id: schema.submissions.requestId,
      n: sql<number>`count(distinct ${schema.submissions.usn})::int`,
      late: sql<number>`count(distinct ${schema.submissions.usn}) filter (where ${schema.submissions.isLate})::int`,
    })
    .from(schema.submissions)
    .where(and(inArray(schema.submissions.requestId, ids), isNull(schema.submissions.deletedAt)))
    .groupBy(schema.submissions.requestId);
  const en = new Map(enr.map((r) => [r.id, r.n]));
  const su = new Map(sub.map((r) => [r.id, r]));
  return rows.map((r) => ({
    id: r.req.id,
    code: r.req.code,
    title: r.req.title,
    status: r.req.status,
    closedReason: r.req.closedReason,
    dueAt: r.req.dueAt,
    latePolicy: r.req.latePolicy,
    subject: { name: r.subject.name, code: r.subject.code },
    dept: { code: r.dept.code },
    staffName: r.staff.name,
    enrolled: en.get(r.req.id) ?? 0,
    submitted: su.get(r.req.id)?.n ?? 0,
    lateCount: su.get(r.req.id)?.late ?? 0,
  }));
}

/** Staff: only their own requests. HOD: every request of their department (read-only). */
export async function listRequestsFor(actor: Actor): Promise<RequestListItem[]> {
  const db = await getDb();
  const notDeleted = isNull(schema.submissionRequests.deletedAt);
  let where;
  if (actor.role === "staff") where = and(notDeleted, eq(schema.submissionRequests.staffId, actor.id));
  else if (actor.role === "hod") {
    if (!actor.departmentIds.length) return [];
    where = and(notDeleted, inArray(schema.subjects.departmentId, actor.departmentIds));
  } else return [];
  await closeExpiredRequests();
  const rows = await baseQuery(db).where(where).orderBy(desc(schema.submissionRequests.createdAt));
  return withCounts(rows);
}

// ── tracker ───────────────────────────────────────────────────

export type TrackerFile = {
  mediaId: string;
  order: number;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  storedPath: string;
  downloadName: string;
};
export type TrackerVersion = {
  submissionId: string;
  version: number;
  receivedAt: Date;
  isLate: boolean;
  ip: string | null;
  userAgent: string | null;
  device: "mobile" | "tablet" | "desktop";
  receiptCode: string;
  files: TrackerFile[];
};
export type TrackerRow = {
  usn: string;
  enrolled: boolean;
  status: "pending" | "submitted" | "late";
  /** Newest first. */
  versions: TrackerVersion[];
};

/** Every enrolled USN (and any removed USN that still has uploads) with its versions and files. No permission check: callers do that. */
export async function getTracker(full: RequestFull): Promise<TrackerRow[]> {
  const db = await getDb();
  const requestId = full.req.id;
  const enrolled = await db.select({ usn: schema.enrollments.usn }).from(schema.enrollments).where(eq(schema.enrollments.requestId, requestId));
  const subs = await db
    .select()
    .from(schema.submissions)
    .where(and(eq(schema.submissions.requestId, requestId), isNull(schema.submissions.deletedAt)))
    .orderBy(desc(schema.submissions.version));
  const files = subs.length
    ? await db
        .select({
          submissionId: schema.submissionFiles.submissionId,
          order: schema.submissionFiles.order,
          mediaId: schema.mediaFiles.id,
          originalName: schema.mediaFiles.originalName,
          sizeBytes: schema.mediaFiles.sizeBytes,
          mimeType: schema.mediaFiles.mimeType,
          storedPath: schema.mediaFiles.storedPath,
        })
        .from(schema.submissionFiles)
        .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.submissionFiles.mediaFileId))
        .where(
          and(
            inArray(
              schema.submissionFiles.submissionId,
              subs.map((s) => s.id),
            ),
            isNull(schema.mediaFiles.deletedAt),
          ),
        )
        .orderBy(schema.submissionFiles.order)
    : [];
  const filesBySub = new Map<string, typeof files>();
  for (const f of files) filesBySub.set(f.submissionId, [...(filesBySub.get(f.submissionId) ?? []), f]);

  const byUsn = new Map<string, TrackerVersion[]>();
  for (const s of subs) {
    const v: TrackerVersion = {
      submissionId: s.id,
      version: s.version,
      receivedAt: s.receivedAt,
      isLate: s.isLate,
      ip: s.ip,
      userAgent: s.userAgent,
      device: deviceTypeOf(s.userAgent),
      receiptCode: s.receiptCode,
      files: (filesBySub.get(s.id) ?? []).map((f) => ({
        mediaId: f.mediaId,
        order: f.order,
        originalName: f.originalName,
        sizeBytes: f.sizeBytes,
        mimeType: f.mimeType,
        storedPath: f.storedPath,
        downloadName: submissionDownloadName({ usn: s.usn, code: full.req.code, version: s.version, order: f.order, storedPath: f.storedPath }),
      })),
    };
    byUsn.set(s.usn, [...(byUsn.get(s.usn) ?? []), v]);
  }
  const enrolledSet = new Set(enrolled.map((e) => e.usn));
  const all = new Set([...enrolledSet, ...byUsn.keys()]);
  return [...all]
    .sort()
    .map((usn) => {
      const versions = byUsn.get(usn) ?? [];
      return { usn, enrolled: enrolledSet.has(usn), versions, status: !versions.length ? "pending" : versions[0].isLate ? "late" : "submitted" } as TrackerRow;
    });
}

/** Latest version of each USN that has one (for "latest only" ZIP downloads). */
export const latestVersions = (rows: TrackerRow[]) => rows.filter((r) => r.versions.length).map((r) => r.versions[0]);

export async function questionFilesOf(requestId: string) {
  const db = await getDb();
  return db
    .select({
      id: schema.mediaFiles.id,
      name: schema.mediaFiles.originalName,
      sizeBytes: schema.mediaFiles.sizeBytes,
      mimeType: schema.mediaFiles.mimeType,
      storedPath: schema.mediaFiles.storedPath,
      order: schema.questionFiles.order,
    })
    .from(schema.questionFiles)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.questionFiles.mediaFileId))
    .where(and(eq(schema.questionFiles.requestId, requestId), isNull(schema.mediaFiles.deletedAt)))
    .orderBy(schema.questionFiles.order);
}

export async function enrolledUsns(requestId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select({ usn: schema.enrollments.usn }).from(schema.enrollments).where(eq(schema.enrollments.requestId, requestId)).orderBy(schema.enrollments.usn);
  return rows.map((r) => r.usn);
}

// ── exports for the archive (workstream F) ────────────────────

export type ClosedRequestSummary = {
  id: string;
  code: string;
  title: string;
  subject: { id: string; name: string; code: string; semester: number };
  department: { id: string; code: string; name: string };
  staff: { id: string; name: string };
  academicYear: string;
  dueAt: Date;
  closedAt: Date | null;
  closedReason: "manual" | "deadline" | null;
  enrolled: number;
  submitted: number;
  fileCount: number;
  totalBytes: number;
};

/**
 * Closed requests across departments with submission totals, for the librarian's archive (LIB-5).
 * The caller must check `isLibrarian`. Filters are optional.
 */
export async function getClosedRequestsWithSubmissions(filter: { departmentId?: string; subjectId?: string; staffId?: string; semester?: number } = {}): Promise<ClosedRequestSummary[]> {
  const db = await getDb();
  await closeExpiredRequests();
  const conds = [eq(schema.submissionRequests.status, "closed"), isNull(schema.submissionRequests.deletedAt)];
  if (filter.departmentId) conds.push(eq(schema.subjects.departmentId, filter.departmentId));
  if (filter.subjectId) conds.push(eq(schema.subjects.id, filter.subjectId));
  if (filter.staffId) conds.push(eq(schema.submissionRequests.staffId, filter.staffId));
  if (filter.semester) conds.push(eq(schema.subjects.semester, filter.semester));
  const rows = await baseQuery(db)
    .where(and(...conds))
    .orderBy(desc(schema.submissionRequests.closedAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.req.id);
  const counts = await withCounts(rows);
  const cm = new Map(counts.map((c) => [c.id, c]));
  const fileStats = await db
    .select({
      id: schema.submissions.requestId,
      n: sql<number>`count(*)::int`,
      bytes: sql<number>`coalesce(sum(${schema.mediaFiles.sizeBytes}), 0)::float8`,
    })
    .from(schema.submissionFiles)
    .innerJoin(schema.submissions, eq(schema.submissions.id, schema.submissionFiles.submissionId))
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.submissionFiles.mediaFileId))
    .where(and(inArray(schema.submissions.requestId, ids), isNull(schema.submissions.deletedAt)))
    .groupBy(schema.submissions.requestId);
  const fm = new Map(fileStats.map((f) => [f.id, f]));
  return rows.map((r) => ({
    id: r.req.id,
    code: r.req.code,
    title: r.req.title,
    subject: { id: r.subject.id, name: r.subject.name, code: r.subject.code, semester: r.subject.semester },
    department: r.dept,
    staff: r.staff,
    academicYear: r.req.academicYear,
    dueAt: r.req.dueAt,
    closedAt: r.req.closedAt,
    closedReason: r.req.closedReason,
    enrolled: cm.get(r.req.id)?.enrolled ?? 0,
    submitted: cm.get(r.req.id)?.submitted ?? 0,
    fileCount: fm.get(r.req.id)?.n ?? 0,
    totalBytes: fm.get(r.req.id)?.bytes ?? 0,
  }));
}

/** Tracker (USNs, versions, files) of one request, for pick-and-add-to-pack screens. Permission is the caller's job (can.viewRequest). */
export const getRequestTracker = async (requestId: string) => {
  const full = await getRequestById(requestId);
  return full ? { request: full, rows: await getTracker(full) } : null;
};
