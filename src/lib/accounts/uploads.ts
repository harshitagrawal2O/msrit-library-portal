import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDb, schema } from "@/db";
import type { RequestMeta } from "@/lib/request-meta";
import { scanFile } from "@/lib/scan";
import { EXT_MIME, dirs, extOf, magicMatches, readHead, resolveStored, storeFile, uploadProblem } from "@/lib/storage";

export type MediaRow = typeof schema.mediaFiles.$inferSelect;
type Kind = "resource" | "hod_request";

/** First problem with a file before anything is written, or null. Checks extension, size and the setting limits. */
export function precheck(file: File, allowedTypes: string[], maxMb: number): string | null {
  if (!file.name) return "Choose a file.";
  return uploadProblem({ fileName: file.name, sizeBytes: file.size, allowedTypes, maxMb });
}

async function logUpload(opts: { actorId: string; kind: Kind; fileName: string; sizeBytes: number; result: "accepted" | "rejected"; reason?: string; meta: RequestMeta }) {
  try {
    const db = await getDb();
    await db.insert(schema.uploadLog).values({
      actorUserId: opts.actorId,
      kind: opts.kind,
      fileName: opts.fileName.slice(0, 200),
      sizeBytes: opts.sizeBytes,
      result: opts.result,
      reason: opts.reason,
      ip: opts.meta.ip,
      userAgent: opts.meta.userAgent,
      deviceType: opts.meta.deviceType,
    });
  } catch (e) {
    console.error("upload log failed", e);
  }
}

/**
 * One uploaded file, all the way in: type and size check, magic bytes, virus scan (scanFile), then stored with a generated
 * name and a media_files row. Every attempt is written to the upload log. Returns a plain message on rejection.
 */
export async function acceptUpload(opts: {
  file: File;
  relDir: string;
  prefix: string;
  kind: Kind;
  departmentId: string;
  actorId: string;
  allowedTypes: string[];
  maxMb: number;
  meta: RequestMeta;
}): Promise<{ ok: false; error: string } | { ok: true; media: MediaRow }> {
  const { file } = opts;
  const reject = async (reason: string) => {
    await logUpload({ actorId: opts.actorId, kind: opts.kind, fileName: file.name, sizeBytes: file.size, result: "rejected", reason, meta: opts.meta });
    return { ok: false as const, error: `${file.name || "The file"}: ${reason}` };
  };
  const problem = precheck(file, opts.allowedTypes, opts.maxMb);
  if (problem) return reject(problem);
  const ext = extOf(file.name);

  await mkdir(resolveStored(dirs.incoming()), { recursive: true });
  const tmp = path.join(resolveStored(dirs.incoming()), `${randomBytes(8).toString("hex")}.part`);
  await writeFile(tmp, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
  try {
    if (!magicMatches(ext, await readHead(tmp))) {
      await rm(tmp, { force: true });
      return reject(`This does not look like a real .${ext} file. Open it on your computer to check it, then try again.`);
    }
    const scan = await scanFile(tmp);
    if (!scan.ok) {
      await rm(tmp, { force: true });
      return reject(scan.reason);
    }
    const stored = await storeFile(tmp, opts.relDir, opts.prefix, ext);
    const db = await getDb();
    const [media] = await db
      .insert(schema.mediaFiles)
      .values({
        originalName: file.name.split(/[\\/]/).pop()!.slice(0, 200),
        storedPath: stored.storedPath,
        mimeType: EXT_MIME[ext] ?? "application/octet-stream", // from the checked extension, never from the browser
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedBy: opts.actorId,
        departmentId: opts.departmentId,
        kind: opts.kind,
        createdBy: opts.actorId,
      })
      .returning();
    await logUpload({ actorId: opts.actorId, kind: opts.kind, fileName: file.name, sizeBytes: stored.sizeBytes, result: "accepted", meta: opts.meta });
    return { ok: true as const, media };
  } catch (e) {
    await rm(tmp, { force: true });
    console.error("upload failed", e);
    return reject("The file could not be saved. Please try again.");
  }
}

/** Only same-site dashboard paths may be used as the page to return to after a form post. */
export function safeBack(back: unknown, fallback: string): string {
  if (typeof back !== "string") return fallback;
  const p = back.split("?")[0];
  return p.startsWith("/dashboard/") && !p.includes("//") && !p.includes("\\") ? p : fallback;
}

export function backWithNotice(req: Request, back: string, tone: "ok" | "error", notice: string): Response {
  const url = new URL(back, req.url);
  url.searchParams.set("tone", tone);
  url.searchParams.set("notice", notice.slice(0, 300));
  return new Response(null, { status: 303, headers: { Location: url.pathname + url.search } });
}
