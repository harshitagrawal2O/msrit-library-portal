import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { rm } from "node:fs/promises";
import { getDb, schema } from "@/db";
import { receiptCode as newReceiptCode } from "@/lib/ids";
import { dirs, EXT_MIME, nextVersion, resolveStored, storeBuffer, storeFile } from "@/lib/storage";
import type { RequestFull } from "./queries";

export type CommitFile = {
  /** Finished file on disk (moved into place) or in-memory bytes (seed data). */
  source: { abs: string } | { data: Buffer };
  originalName: string;
  ext: string;
};

export type Committed = {
  submissionId: string;
  version: number;
  receiptCode: string;
  receivedAt: Date;
  files: { name: string; ext: string; sizeBytes: number; mediaId: string }[];
};

// One finalize at a time per (request, USN) inside this process. The unique index on (request, usn, version) is the backstop.
const locks = new Map<string, Promise<unknown>>();
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const run = prev.catch(() => undefined).then(fn);
  locks.set(key, run);
  try {
    return await run;
  } finally {
    if (locks.get(key) === run) locks.delete(key);
  }
}

/**
 * Store the files under submissions/<year>/<dept>/<subject>/<code>/<usn>/vN.ext (never overwriting), then write the
 * media_files, submissions and submission_files rows. Each call is a NEW version (STU-5). If anything fails after files
 * were moved into place they are removed again, so a failed upload leaves nothing behind.
 */
export async function commitSubmission(opts: {
  full: RequestFull;
  usn: string;
  files: CommitFile[];
  isLate: boolean;
  ip: string | null;
  userAgent: string | null;
  receivedAt?: Date;
}): Promise<Committed> {
  const { full, usn } = opts;
  const { req, subject, dept } = full;
  const dir = dirs.submission(req.academicYear, dept.code, subject.code, req.code, usn);
  return withLock(`${req.id}:${usn}`, async () => {
    const db = await getDb();
    for (let attempt = 0; attempt < 4; attempt++) {
      const [{ max }] = await db
        .select({ max: sql<number>`coalesce(max(${schema.submissions.version}), 0)::int` })
        .from(schema.submissions)
        .where(and(eq(schema.submissions.requestId, req.id), eq(schema.submissions.usn, usn)));
      const version = Math.max(max + 1, await nextVersion(dir));
      const stored: Awaited<ReturnType<typeof storeFile>>[] = [];
      try {
        for (const f of opts.files) {
          stored.push("abs" in f.source ? await storeFile(f.source.abs, dir, `v${version}`, f.ext) : await storeBuffer(dir, `v${version}`, f.ext, f.source.data));
        }
        const receiptCode = newReceiptCode();
        const receivedAt = opts.receivedAt ?? new Date();
        const result = await db.transaction(async (tx) => {
          const [sub] = await tx
            .insert(schema.submissions)
            .values({ requestId: req.id, usn, version, receivedAt, isLate: opts.isLate, ip: opts.ip, userAgent: opts.userAgent, receiptCode })
            .returning();
          const out: Committed["files"] = [];
          for (let i = 0; i < stored.length; i++) {
            const f = opts.files[i];
            const [m] = await tx
              .insert(schema.mediaFiles)
              .values({
                originalName: f.originalName.slice(0, 255),
                storedPath: stored[i].storedPath,
                mimeType: EXT_MIME[f.ext] ?? "application/octet-stream",
                sizeBytes: stored[i].sizeBytes,
                sha256: stored[i].sha256,
                uploadedBy: null,
                departmentId: dept.id,
                kind: "submission",
              })
              .returning();
            await tx.insert(schema.submissionFiles).values({ submissionId: sub.id, mediaFileId: m.id, order: i });
            out.push({ name: f.originalName, ext: f.ext, sizeBytes: stored[i].sizeBytes, mediaId: m.id });
          }
          return { sub, out };
        });
        return { submissionId: result.sub.id, version, receiptCode, receivedAt, files: result.out };
      } catch (e) {
        for (const s of stored) await rm(resolveStored(s.storedPath), { force: true }).catch(() => undefined);
        const code = (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
        if (code === "23505" && attempt < 3) continue; // another upload took this version number: try the next
        throw e;
      }
    }
    throw new Error("Could not allocate a version number");
  });
}

/** Highest version a USN has for a request (0 when none). */
export async function latestVersionOf(requestId: string, usn: string): Promise<number> {
  const db = await getDb();
  const [r] = await db
    .select({ max: sql<number>`coalesce(max(${schema.submissions.version}), 0)::int` })
    .from(schema.submissions)
    .where(and(eq(schema.submissions.requestId, requestId), eq(schema.submissions.usn, usn), isNull(schema.submissions.deletedAt)));
  return r?.max ?? 0;
}
