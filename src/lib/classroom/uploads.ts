import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { audit } from "@/lib/audit";
import { dataRoot, extOf, magicMatches, readHead, uploadProblem } from "@/lib/storage";
import { scanFile } from "@/lib/scan";
import type { RequestMeta } from "@/lib/request-meta";
import { commitSubmission, withLock, type Committed } from "./commit";
import { HARD_MAX_FILES, HARD_MAX_MB, MAX_CHUNK_BYTES, STALE_UPLOAD_MS, UPLOAD_ID_RE } from "./config";
import { logUpload } from "./limits";
import type { RequestFull } from "./queries";

/**
 * Resumable chunked uploads. Partial data lives in <LIBRARY_DATA_DIR>/tmp/<uploadId>/ :
 *   meta.json  written once when the upload starts (who, which request, which files, late or not)
 *   0.part, 1.part ...  the bytes received so far; the SIZE OF THE FILE is the offset, so a retry can never double-write.
 * Nothing in tmp is ever served. Finished files are moved to their final path by commitSubmission.
 */
export type UploadMeta = {
  id: string;
  requestId: string;
  code: string;
  usn: string;
  startedAt: number;
  isLate: boolean;
  ip: string | null;
  userAgent: string | null;
  files: { name: string; size: number; ext: string }[];
};

const tmpRoot = () => path.join(dataRoot(), "tmp");
const dirOf = (id: string) => {
  if (!UPLOAD_ID_RE.test(id)) throw new Error("bad upload id");
  return path.join(tmpRoot(), id);
};
export const partPath = (id: string, index: number) => path.join(dirOf(id), `${index}.part`);

export async function createUploadSession(m: Omit<UploadMeta, "id">): Promise<UploadMeta> {
  const meta: UploadMeta = { ...m, id: randomBytes(24).toString("hex") };
  const dir = dirOf(meta.id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta), { flag: "wx" });
  for (let i = 0; i < meta.files.length; i++) await writeFile(partPath(meta.id, i), "", { flag: "wx" });
  return meta;
}

export async function readUploadMeta(id: string): Promise<UploadMeta | null> {
  if (!UPLOAD_ID_RE.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(dirOf(id), "meta.json"), "utf8")) as UploadMeta;
  } catch {
    return null;
  }
}

export async function receivedSizes(meta: UploadMeta): Promise<number[]> {
  return Promise.all(meta.files.map((_, i) => stat(partPath(meta.id, i)).then((s) => s.size).catch(() => 0)));
}

export async function dropUpload(id: string): Promise<void> {
  if (!UPLOAD_ID_RE.test(id)) return;
  await rm(dirOf(id), { recursive: true, force: true });
}

export type DonePayload = {
  ok: true;
  receiptCode: string;
  version: number;
  late: boolean;
  receivedAt: string;
  files: { name: string; sizeBytes: number }[];
};

/** After a successful finalize the parts are already moved; keep only the answer so a retried finalize gets the same receipt. */
async function completeUpload(meta: UploadMeta, payload: DonePayload) {
  await rm(path.join(dirOf(meta.id), "0.part"), { force: true }); // (parts were moved; this clears any left over)
  for (let i = 1; i < meta.files.length; i++) await rm(partPath(meta.id, i), { force: true });
  await writeFile(path.join(dirOf(meta.id), "done.json"), JSON.stringify(payload));
}

export async function readDone(id: string): Promise<DonePayload | null> {
  if (!UPLOAD_ID_RE.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(dirOf(id), "done.json"), "utf8")) as DonePayload;
  } catch {
    return null;
  }
}

/** Append one chunk at `offset`. Returns the new size, or { conflict } with the size the server really has. */
export async function writeChunk(meta: UploadMeta, index: number, offset: number, data: Buffer): Promise<{ received: number } | { conflict: number } | { tooBig: true }> {
  return withLock(`chunk:${meta.id}:${index}`, async () => {
    const file = meta.files[index];
    const abs = partPath(meta.id, index);
    const current = await stat(abs).then((st) => st.size, () => -1);
    if (current < 0) return { tooBig: true as const };
    if (current !== offset) return { conflict: current };
    if (offset + data.length > file.size || data.length > MAX_CHUNK_BYTES) return { tooBig: true as const };
    const fh = await open(abs, "r+");
    try {
      await fh.write(data, 0, data.length, offset);
    } finally {
      await fh.close();
    }
    return { received: offset + data.length };
  });
}

/** May this upload still make progress? It began before the deadline (or the policy accepts late files). */
export function uploadStillAllowed(full: RequestFull, meta: UploadMeta): string | null {
  const { req } = full;
  if (req.status === "open") return null;
  if (req.closedReason === "deadline" && meta.startedAt <= req.dueAt.getTime()) return null; // began before the deadline: may finish
  return "This submission is closed and is not accepting files.";
}

export type StartInput = { name: string; size: number }[];

/** Validate the file list against the request rules (also run in the browser, the server never trusts it). */
export function checkFileList(full: RequestFull, files: StartInput): string | null {
  const { req } = full;
  const allowed = (req.allowedTypes as string[]) ?? [];
  const maxFiles = Math.min(req.maxFiles, HARD_MAX_FILES);
  if (!files.length) return "Choose at least one file.";
  if (files.length > maxFiles) return `You can upload up to ${maxFiles} file${maxFiles === 1 ? "" : "s"} at a time.`;
  for (const f of files) {
    const p = uploadProblem({ fileName: f.name, sizeBytes: f.size, allowedTypes: allowed, maxMb: Math.min(req.maxSizeMb, HARD_MAX_MB) });
    if (p) return `${f.name}: ${p}`;
  }
  return null;
}

export type FinalizeResult =
  | { ok: true; committed: Committed; late: boolean }
  | { ok: false; status: number; error: string; remove?: boolean };

/** Check everything about the finished upload, then move the files into place. Rejections remove the partial data. */
export async function finalizeUpload(opts: { full: RequestFull; meta: UploadMeta; reqMeta: RequestMeta }): Promise<FinalizeResult> {
  const { full, meta, reqMeta } = opts;
  const reject = async (status: number, error: string, fileName = meta.files[0]?.name ?? "upload"): Promise<FinalizeResult> => {
    await logUpload({ meta: reqMeta, kind: "file", requestId: meta.requestId, usn: meta.usn, fileName, sizeBytes: meta.files.reduce((a, f) => a + f.size, 0), result: "rejected", reason: error });
    await dropUpload(meta.id);
    return { ok: false, status, error, remove: true };
  };

  const denied = uploadStillAllowed(full, meta);
  if (denied) return reject(403, denied);

  const sizes = await receivedSizes(meta);
  if (sizes.some((s, i) => s !== meta.files[i].size)) return { ok: false, status: 409, error: "The upload is not complete yet." };

  // re-check what the client declared against the real bytes
  const problem = checkFileList(full, meta.files);
  if (problem) return reject(422, problem);
  for (let i = 0; i < meta.files.length; i++) {
    const f = meta.files[i];
    const ext = extOf(f.name);
    const head = await readHead(partPath(meta.id, i), 16);
    if (!magicMatches(ext, head)) {
      return reject(422, `${f.name} does not look like a real ${ext.toUpperCase()} file. Check that it was saved in that format.`, f.name);
    }
    const scan = await scanFile(partPath(meta.id, i));
    if (!scan.ok) return reject(422, `${f.name}: ${scan.reason}`, f.name);
  }

  let committed: Committed;
  try {
    committed = await commitSubmission({
      full,
      usn: meta.usn,
      isLate: meta.isLate,
      ip: meta.ip,
      userAgent: meta.userAgent,
      files: meta.files.map((f, i) => ({ source: { abs: partPath(meta.id, i) }, originalName: f.name, ext: extOf(f.name) })),
    });
  } catch (e) {
    console.error("SUBMISSION COMMIT FAILED", e);
    await dropUpload(meta.id);
    await logUpload({ meta: reqMeta, kind: "file", requestId: meta.requestId, usn: meta.usn, fileName: meta.files[0].name, result: "rejected", reason: "server error while saving" });
    return { ok: false, status: 500, error: "We could not save your files. Please try again.", remove: true };
  }
  await completeUpload(meta, {
    ok: true,
    receiptCode: committed.receiptCode,
    version: committed.version,
    late: meta.isLate,
    receivedAt: committed.receivedAt.toISOString(),
    files: committed.files.map((f) => ({ name: f.name, sizeBytes: f.sizeBytes })),
  });
  for (const f of committed.files) {
    await logUpload({ meta: reqMeta, kind: "file", requestId: meta.requestId, usn: meta.usn, fileName: f.name, sizeBytes: f.sizeBytes, result: "accepted" });
  }
  await audit({
    actor: { name: meta.usn },
    action: "submission.upload",
    targetType: "submission",
    targetId: committed.submissionId,
    departmentId: full.dept.id,
    ip: reqMeta.ip,
    details: { requestId: meta.requestId, code: meta.code, version: committed.version, late: meta.isLate, files: committed.files.length, receipt: committed.receiptCode },
  });
  return { ok: true, committed, late: meta.isLate };
}

/** Cron: remove partial uploads that have not received a byte for a day. Returns how many were removed. */
export async function cleanStaleUploads(now = Date.now()): Promise<number> {
  let removed = 0;
  let names: string[] = [];
  try {
    names = await readdir(tmpRoot());
  } catch {
    return 0;
  }
  for (const n of names) {
    if (!UPLOAD_ID_RE.test(n)) continue;
    const dir = path.join(tmpRoot(), n);
    let newest = 0;
    try {
      for (const f of await readdir(dir)) newest = Math.max(newest, (await stat(path.join(dir, f))).mtimeMs);
      newest = Math.max(newest, (await stat(dir)).mtimeMs);
    } catch {
      continue;
    }
    if (now - newest > STALE_UPLOAD_MS) {
      await rm(dir, { recursive: true, force: true });
      removed++;
    }
  }
  return removed;
}
