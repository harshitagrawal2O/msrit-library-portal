import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { type Actor } from "@/lib/permissions";
import { scanFile } from "@/lib/scan";
import { getSetting } from "@/lib/settings";
import { dirs, EXT_MIME, extOf, magicMatches, readHead, resolveStored, storeBuffer, storeFile, uploadProblem } from "@/lib/storage";
import type { MediaInfo } from "./render-ctx";

export const SITE_IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "gif"];
export const SITE_FILE_EXT = ["pdf", "mp4"];
export const MAX_IMAGE_SIDE = 2400;

export type IngestResult = { ok: true; media: MediaInfo } | { ok: false; error: string };

/**
 * Accept one upload into the site media library (CMS-5).
 * Order of checks: size and type, magic bytes, virus scan, then for images a re-encode with sharp (max 2400 px, WebP) which
 * also strips metadata. Files are stored under site/media with a generated name; the original name lives only in the database.
 */
export async function ingestSiteMedia(opts: {
  actor: Pick<Actor, "id" | "name">;
  departmentId: string | null;
  file: File;
  alt: string;
  decorative: boolean;
  ip: string | null;
  userAgent: string | null;
}): Promise<IngestResult> {
  const { file, actor } = opts;
  const db = await getDb();
  const name = (file.name || "upload").slice(0, 200);
  const ext = extOf(name);
  const maxMb = await getSetting("upload.maxMb");
  const logResult = (result: "accepted" | "rejected", reason?: string) =>
    db
      .insert(schema.uploadLog)
      .values({ actorUserId: actor.id, kind: "site_media", fileName: name, sizeBytes: file.size, result, reason, ip: opts.ip, userAgent: opts.userAgent })
      .catch((e) => console.error("upload log failed", e));
  const reject = async (error: string): Promise<IngestResult> => {
    await logResult("rejected", error);
    return { ok: false, error };
  };

  const problem = uploadProblem({ fileName: name, sizeBytes: file.size, allowedTypes: [...SITE_IMAGE_EXT, ...SITE_FILE_EXT], maxMb });
  if (problem) return reject(problem.replace("Allowed: ", "Allowed here: "));
  const isImage = SITE_IMAGE_EXT.includes(ext);
  const alt = opts.alt.trim().slice(0, 300);
  if (isImage && !alt && !opts.decorative) return reject("Describe the picture in a few words (the alt text), or tick that it is decorative. Screen readers read this aloud.");

  const incoming = resolveStored(dirs.incoming());
  await mkdir(incoming, { recursive: true });
  const tmp = path.join(incoming, `site-${randomUUID()}.${ext}.part`);
  try {
    await writeFile(tmp, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
    if (!magicMatches(ext, await readHead(tmp))) return reject(`This file does not look like a real ${ext.toUpperCase()} file. Check that it was not renamed from another type.`);
    const scan = await scanFile(tmp);
    if (!scan.ok) return reject(scan.reason);

    const prefix = `${isImage ? "img" : "file"}-${randomUUID().slice(0, 12)}`;
    let stored;
    let mime: string;
    let width: number | null = null;
    let height: number | null = null;
    if (isImage && ext === "gif") {
      // animated GIFs are kept as they are (re-encoding would drop frames); only the size is read
      let meta;
      try {
        meta = await sharp(tmp).metadata();
      } catch {
        return reject("This picture could not be read. Try saving it again as JPG or PNG.");
      }
      width = meta.width ?? null;
      height = meta.pageHeight ?? meta.height ?? null;
      stored = await storeFile(tmp, dirs.siteMedia(), prefix, "gif");
      mime = "image/gif";
    } else if (isImage) {
      let out;
      try {
        out = await sharp(tmp, { failOn: "error", limitInputPixels: 120_000_000 })
          .rotate()
          .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer({ resolveWithObject: true });
      } catch {
        return reject("This picture could not be read. Try saving it again as JPG or PNG.");
      }
      width = out.info.width;
      height = out.info.height;
      stored = await storeBuffer(dirs.siteMedia(), prefix, "webp", out.data);
      mime = "image/webp";
    } else {
      stored = await storeFile(tmp, dirs.siteMedia(), prefix, ext);
      mime = EXT_MIME[ext];
    }

    const [row] = await db
      .insert(schema.mediaFiles)
      .values({
        originalName: name,
        storedPath: stored.storedPath,
        mimeType: mime,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedBy: actor.id,
        departmentId: opts.departmentId,
        kind: "site",
        width,
        height,
        alt: isImage ? alt : null,
        createdBy: actor.id,
      })
      .returning();
    await logResult("accepted");
    await audit({ actor, action: "media.upload", targetType: "media", targetId: row.id, departmentId: opts.departmentId, details: { name, mime, sizeBytes: stored.sizeBytes }, ip: opts.ip });
    return { ok: true, media: { id: row.id, name: row.originalName, mime: row.mimeType, width: row.width, height: row.height, alt: row.alt ?? "", size: row.sizeBytes } };
  } catch (e) {
    console.error("site media upload failed", e);
    return reject("The file could not be saved. Please try again.");
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
}
