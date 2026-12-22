import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, readdir, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

/**
 * File store on the library server's disk (PRD "File storage, versions, logs and backups").
 *
 *   <root>/site/media/
 *   <root>/departments/<DEPT>/resources/
 *   <root>/coursepacks/<YEAR>/<SUBJECT>/
 *   <root>/submissions/<YEAR>/<DEPT>/<SUBJECT>/<REQUEST_CODE>/<USN>/v1.pdf, v2.pdf, ...
 *
 * Rules enforced here: files are never overwritten (a re-upload takes the next free name), stored names are generated
 * (the original name lives only in the database), every path is checked to stay inside the root, a SHA-256 is returned.
 * Root: LIBRARY_DATA_DIR (production: /data/library). Local development: ./.data/library.
 */
export const dataRoot = () => path.resolve(process.env.LIBRARY_DATA_DIR ?? path.join(process.cwd(), ".data", "library"));

/** One safe path segment: letters, digits, dash, underscore; upper/lower preserved. Throws on empty. */
export function seg(value: string): string {
  const s = value.normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  if (!s) throw new Error("Empty path segment");
  return s;
}

export const dirs = {
  siteMedia: () => "site/media",
  departmentResources: (dept: string) => `departments/${seg(dept)}/resources`,
  coursePack: (year: string, subject: string) => `coursepacks/${seg(year)}/${seg(subject)}`,
  submission: (year: string, dept: string, subject: string, requestCode: string, usn: string) =>
    `submissions/${seg(year)}/${seg(dept)}/${seg(subject)}/${seg(requestCode)}/${seg(usn)}`,
  questionFiles: (year: string, dept: string, subject: string, requestCode: string) =>
    `submissions/${seg(year)}/${seg(dept)}/${seg(subject)}/${seg(requestCode)}/_question`,
  hodRequests: (dept: string) => `departments/${seg(dept)}/requests`,
  incoming: () => "_incoming", // temporary upload area, cleaned by the job worker
};

/** Absolute path for a stored relative path; throws if it would leave the root. */
export function resolveStored(rel: string): string {
  const root = dataRoot();
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error("Path escapes the data root");
  return abs;
}

export type Stored = { storedPath: string; sizeBytes: number; sha256: string };

async function hashFile(abs: string): Promise<{ sha256: string; size: number }> {
  const h = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(abs)) {
    h.update(chunk as Buffer);
    size += (chunk as Buffer).length;
  }
  return { sha256: h.digest("hex"), size };
}

/** Pick `<base>.<ext>` or the next free `<base>-2.<ext>`; for version files use vN names with `nextVersionName`. */
async function freeName(relDir: string, base: string, ext: string): Promise<string> {
  const e = ext ? `.${ext.toLowerCase().replace(/[^a-z0-9]/g, "")}` : "";
  for (let i = 1; i < 10_000; i++) {
    const name = i === 1 ? `${base}${e}` : `${base}-${i}${e}`;
    try {
      await stat(resolveStored(`${relDir}/${name}`));
    } catch {
      return name;
    }
  }
  throw new Error("No free file name");
}

/** Store bytes under relDir with a generated name `<namePrefix>.<ext>` (never overwrites). */
export async function storeBuffer(relDir: string, namePrefix: string, ext: string, data: Buffer | Uint8Array): Promise<Stored> {
  await mkdir(resolveStored(relDir), { recursive: true });
  const name = await freeName(relDir, seg(namePrefix), ext);
  const rel = `${relDir}/${name}`;
  const abs = resolveStored(rel);
  const tmp = `${abs}.${randomBytes(4).toString("hex")}.part`;
  await writeFile(tmp, data, { flag: "wx" });
  await rename(tmp, abs);
  const { sha256, size } = await hashFile(abs);
  return { storedPath: rel, sizeBytes: size, sha256 };
}

/** Move a finished temporary file (for example from the resumable upload area) into place. Never overwrites. */
export async function storeFile(srcAbs: string, relDir: string, namePrefix: string, ext: string): Promise<Stored> {
  await mkdir(resolveStored(relDir), { recursive: true });
  const name = await freeName(relDir, seg(namePrefix), ext);
  const rel = `${relDir}/${name}`;
  const abs = resolveStored(rel);
  try {
    await rename(srcAbs, abs);
  } catch {
    await copyFile(srcAbs, abs); // different device
    await rm(srcAbs, { force: true });
  }
  const { sha256, size } = await hashFile(abs);
  return { storedPath: rel, sizeBytes: size, sha256 };
}

/** Next version number for a USN folder: counts existing `v<N>` names (v1, v2-1, ...). */
export async function nextVersion(relDir: string): Promise<number> {
  let max = 0;
  try {
    for (const f of await readdir(resolveStored(relDir))) {
      const m = /^v(\d+)/.exec(f);
      if (m) max = Math.max(max, Number(m[1]));
    }
  } catch {
    /* folder not created yet */
  }
  return max + 1;
}

/** Stream a stored file as a web Response with safe headers. Images may be inline; everything else is an attachment. */
export async function fileResponse(opts: { storedPath: string; mimeType: string; downloadName: string; allowInline?: boolean; cache?: string }): Promise<Response> {
  const abs = resolveStored(opts.storedPath);
  const st = await stat(abs);
  const inline = !!opts.allowInline && /^(image\/(png|jpe?g|webp|gif)|application\/pdf)$/.test(opts.mimeType);
  const safeName = opts.downloadName.replace(/[^\x20-\x7e]+|["\\/]+/g, "_"); // printable ASCII only; the full name goes in filename*
  const body = Readable.toWeb(createReadStream(abs)) as unknown as ReadableStream;
  return new Response(body, {
    headers: {
      "Content-Type": opts.mimeType,
      "Content-Length": String(st.size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(opts.downloadName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'", // an uploaded HTML/SVG can never run script on our origin
      "Cache-Control": opts.cache ?? "private, no-store",
    },
  });
}

// ── content checks ──────────────────────────────────────────────

export const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  zip: "application/zip",
  mp4: "video/mp4",
};

export const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

/** Does the first bytes of the file match what its extension claims? (Blocks an .exe renamed to .pdf.) */
export function magicMatches(ext: string, head: Uint8Array): boolean {
  const b = (...v: number[]) => v.every((x, i) => head[i] === x);
  switch (ext) {
    case "pdf":
      return b(0x25, 0x50, 0x44, 0x46);
    case "png":
      return b(0x89, 0x50, 0x4e, 0x47);
    case "jpg":
    case "jpeg":
      return b(0xff, 0xd8, 0xff);
    case "gif":
      return b(0x47, 0x49, 0x46, 0x38);
    case "webp":
      return b(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45;
    case "zip":
    case "docx":
    case "pptx":
    case "xlsx":
      return b(0x50, 0x4b, 0x03, 0x04) || b(0x50, 0x4b, 0x05, 0x06);
    case "mp4":
      return head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70; // "ftyp"
    default:
      return false;
  }
}

export async function readHead(abs: string, n = 16): Promise<Uint8Array> {
  const fh = await open(abs, "r");
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

/** Why an upload must be rejected, or null. Call before storing. */
export function uploadProblem(opts: { fileName: string; sizeBytes: number; allowedTypes: string[]; maxMb: number }): string | null {
  const ext = extOf(opts.fileName);
  if (!ext || !opts.allowedTypes.includes(ext)) return `This file type is not allowed. Allowed: ${opts.allowedTypes.join(", ").toUpperCase()}.`;
  if (opts.sizeBytes <= 0) return "The file is empty.";
  if (opts.sizeBytes > opts.maxMb * 1024 * 1024) return `The file is larger than ${opts.maxMb} MB.`;
  return null;
}

// ── disk usage for the Storage page (LIB-8) ─────────────────────

export async function folderSize(abs: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await readdir(abs, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    const p = path.join(abs, e.name);
    if (e.isDirectory()) total += await folderSize(p);
    else if (e.isFile()) total += (await stat(p)).size;
  }
  return total;
}

export async function diskUsage(): Promise<{ totalBytes: number; freeBytes: number; usedPercent: number }> {
  await mkdir(dataRoot(), { recursive: true });
  const s = await statfs(dataRoot());
  const totalBytes = Number(s.blocks) * Number(s.bsize);
  const freeBytes = Number(s.bavail) * Number(s.bsize);
  return { totalBytes, freeBytes, usedPercent: totalBytes ? Math.round(((totalBytes - freeBytes) / totalBytes) * 100) : 0 };
}
