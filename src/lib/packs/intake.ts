import "server-only";
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getDb, schema } from "@/db";
import type { Actor } from "@/lib/permissions";
import type { RequestMeta } from "@/lib/request-meta";
import { scanFile } from "@/lib/scan";
import { getSetting } from "@/lib/settings";
import { dirs, EXT_MIME, extOf, magicMatches, readHead, resolveStored, storeFile, uploadProblem } from "@/lib/storage";
import type { MediaRow, PackRecord } from "./access";

/** Original file name as the person sees it: no folders, no control characters, at most 200 characters. */
export function cleanFileName(name: string): string {
  const last = name.split(/[\\/]/).pop() ?? "file";
  // eslint-disable-next-line no-control-regex
  const s = last.replace(/[\u0000-\u001f\u007f]+/g, "").trim().slice(-200);
  return s || "file";
}

async function logUpload(actor: Pick<Actor, "id">, meta: RequestMeta, fileName: string, sizeBytes: number | null, result: "accepted" | "rejected", reason?: string) {
  try {
    const db = await getDb();
    await db.insert(schema.uploadLog).values({
      actorUserId: actor.id,
      kind: "coursepack",
      fileName: fileName.slice(0, 255),
      sizeBytes,
      result,
      reason,
      ip: meta.ip,
      userAgent: meta.userAgent,
      deviceType: meta.deviceType,
    });
  } catch (e) {
    console.error("UPLOAD LOG FAILED", e);
  }
}

async function tempPath(ext: string) {
  const rel = `${dirs.incoming()}/${randomBytes(8).toString("hex")}.${ext || "bin"}.part`;
  await mkdir(path.dirname(resolveStored(rel)), { recursive: true });
  return resolveStored(rel);
}

/** `<section>-<time><random>`: a generated stored name; the original name is kept only in the database. */
const storedPrefix = (section: string) => `${section.replace(/_/g, "-")}-${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;

async function recordMedia(opts: {
  rec: PackRecord;
  actor: Pick<Actor, "id">;
  originalName: string;
  mimeType: string;
  stored: { storedPath: string; sizeBytes: number; sha256: string };
}): Promise<MediaRow> {
  const db = await getDb();
  const [media] = await db
    .insert(schema.mediaFiles)
    .values({
      originalName: opts.originalName,
      storedPath: opts.stored.storedPath,
      mimeType: opts.mimeType,
      sizeBytes: opts.stored.sizeBytes,
      sha256: opts.stored.sha256,
      uploadedBy: opts.actor.id,
      departmentId: opts.rec.department.id,
      kind: "coursepack",
      createdBy: opts.actor.id,
    })
    .returning();
  return media;
}

export type Intake = { ok: true; media: MediaRow } | { ok: false; error: string };

/**
 * Take one uploaded file into a pack's folder: size and type check, magic bytes, virus scan, stored under
 * coursepacks/<year>/<subject code>/ with a generated name (never overwrites), then a media_files row.
 * Every attempt is written to the upload log.
 */
export async function intakeFile(opts: { file: File; rec: PackRecord; section: string; actor: Pick<Actor, "id">; meta: RequestMeta }): Promise<Intake> {
  const { file, rec, actor, meta } = opts;
  const originalName = cleanFileName(file.name);
  const reject = async (error: string): Promise<Intake> => {
    await logUpload(actor, meta, originalName, file.size, "rejected", error);
    return { ok: false, error };
  };
  const [allowedTypes, maxMb] = await Promise.all([getSetting("upload.allowedTypes"), getSetting("upload.maxMb")]);
  const problem = uploadProblem({ fileName: originalName, sizeBytes: file.size, allowedTypes, maxMb });
  if (problem) return reject(problem);
  const ext = extOf(originalName);
  const tmp = await tempPath(ext);
  try {
    await pipeline(Readable.fromWeb(file.stream() as never), createWriteStream(tmp, { flags: "wx" }));
    if (!magicMatches(ext, await readHead(tmp))) {
      await rm(tmp, { force: true });
      return reject(`This file does not look like a real ${ext.toUpperCase()} file. Check the file and try again.`);
    }
    const scan = await scanFile(tmp);
    if (!scan.ok) {
      await rm(tmp, { force: true });
      return reject(scan.reason);
    }
    const stored = await storeFile(tmp, dirs.coursePack(rec.pack.academicYear, rec.subject.code), storedPrefix(opts.section), ext);
    const media = await recordMedia({ rec, actor, originalName, mimeType: EXT_MIME[ext] ?? "application/octet-stream", stored });
    await logUpload(actor, meta, originalName, stored.sizeBytes, "accepted");
    return { ok: true, media };
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {});
    console.error("PACK UPLOAD FAILED", e);
    return reject("The file could not be saved. Please try again.");
  }
}

/** Copy an existing stored file (for example a student submission) into the pack folder as a new media row. The original stays. */
export async function copyIntoPack(opts: { source: MediaRow; rec: PackRecord; section: string; actor: Pick<Actor, "id"> }): Promise<MediaRow> {
  const ext = extOf(opts.source.originalName) || extOf(opts.source.storedPath);
  const tmp = await tempPath(ext);
  try {
    await copyFile(resolveStored(opts.source.storedPath), tmp);
    const stored = await storeFile(tmp, dirs.coursePack(opts.rec.pack.academicYear, opts.rec.subject.code), storedPrefix(opts.section), ext);
    return await recordMedia({ rec: opts.rec, actor: opts.actor, originalName: opts.source.originalName, mimeType: opts.source.mimeType, stored });
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}
