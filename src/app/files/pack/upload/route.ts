import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { COURSE_PACK_SECTIONS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getActor } from "@/lib/auth/guards";
import { isLibrarian } from "@/lib/permissions";
import { isUuid, loadPack, packRights } from "@/lib/packs/access";
import { DEFAULT_FILE_TYPE, STAFF_SECTIONS } from "@/lib/packs/constants";
import { intakeFile } from "@/lib/packs/intake";
import type { PreviousFile } from "@/lib/packs/types";
import { insertItem } from "@/lib/packs/write";
import { metaFrom, sameOrigin } from "@/lib/request-meta";

/**
 * Upload into a course pack (add a file) or replace the file of an item. A route handler instead of a server action
 * because a server action body is capped at 1 MB. Same checks as the actions: signed in, can.* rights for this pack,
 * archived packs refused, type and size, magic bytes, virus scan, never overwrite.
 */
const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const fields = z.object({
  mode: z.enum(["add", "replace"]),
  packId: z.string().refine(isUuid),
  section: z.enum(COURSE_PACK_SECTIONS).optional(),
  itemId: z.string().refine(isUuid).optional(),
  title: z.string().trim().max(200).optional(),
  unit: z.string().trim().max(40).optional(),
  fileType: z.string().trim().max(40).optional(),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: "This request did not come from the portal." });
  const actor = await getActor();
  if (!actor) return json(401, { error: "Your session has ended. Please sign in again." });
  if (actor.user.mustChangePassword) return json(403, { error: "Please set a new password first." });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json(400, { error: "The upload could not be read. Please try again." });
  }
  const file = form.get("file");
  const parsed = fields.safeParse({
    mode: form.get("mode"),
    packId: form.get("packId"),
    section: form.get("section") || undefined,
    itemId: form.get("itemId") || undefined,
    title: String(form.get("title") ?? ""),
    unit: String(form.get("unit") ?? ""),
    fileType: String(form.get("fileType") ?? ""),
  });
  if (!parsed.success || !(file instanceof File) || file.size === 0) return json(400, { error: "Choose a file to upload." });
  const f = parsed.data;

  const rec = await loadPack(f.packId);
  if (!rec) return json(404, { error: "This course pack was not found." });
  const rights = await packRights(actor, rec);
  if (!rights.view || !rights.edit) {
    if (rec.pack.archived && rights.view) return json(409, { error: "This pack is archived and read only." });
    return json(403, { error: "You cannot add material to this subject." });
  }
  const meta = metaFrom(req.headers);
  const db = await getDb();

  if (f.mode === "add") {
    if (!f.section) return json(400, { error: "Choose a section." });
    if (!isLibrarian(actor) && !STAFF_SECTIONS.includes(f.section)) return json(403, { error: "Only the library can add to this section." });
    const result = await intakeFile({ file, rec, section: f.section, actor, meta });
    if (!result.ok) return json(422, { error: result.error });
    const title = f.title || result.media.originalName.replace(/\.[^.]+$/, "");
    const item = await insertItem({
      actor,
      rec,
      section: f.section,
      title,
      media: result.media,
      source: isLibrarian(actor) ? "librarian" : "staff",
      unit: f.unit,
      fileType: f.fileType || DEFAULT_FILE_TYPE[f.section],
    });
    await audit({
      actor,
      action: "item.upload",
      targetType: "course_pack_item",
      targetId: item.id,
      departmentId: rec.department.id,
      ip: meta.ip,
      details: { pack: rec.pack.id, section: f.section, title, file: result.media.originalName, bytes: result.media.sizeBytes, sha256: result.media.sha256 },
    });
    return json(200, { ok: true, itemId: item.id });
  }

  // replace
  if (!f.itemId) return json(400, { error: "Choose the file to replace." });
  const [item] = await db
    .select()
    .from(schema.coursePackItems)
    .where(and(eq(schema.coursePackItems.id, f.itemId), eq(schema.coursePackItems.coursePackId, rec.pack.id), isNull(schema.coursePackItems.deletedAt)))
    .limit(1);
  if (!item) return json(404, { error: "That file was not found in this pack." });
  if (!isLibrarian(actor) && (item.section === "sample_answers" || item.source === "submission")) return json(403, { error: "Only the library can change student work." });
  const result = await intakeFile({ file, rec, section: item.section, actor, meta });
  if (!result.ok) return json(422, { error: result.error });
  const previous: PreviousFile[] = Array.isArray(item.previousFiles) ? (item.previousFiles as PreviousFile[]) : [];
  if (item.mediaFileId) {
    const [old] = await db.select({ name: schema.mediaFiles.originalName }).from(schema.mediaFiles).where(eq(schema.mediaFiles.id, item.mediaFileId)).limit(1);
    previous.push({ mediaFileId: item.mediaFileId, replacedAt: new Date().toISOString(), replacedBy: actor.name, name: old?.name ?? null });
  }
  await db.update(schema.coursePackItems).set({ mediaFileId: result.media.id, previousFiles: previous }).where(eq(schema.coursePackItems.id, item.id));
  await audit({
    actor,
    action: "item.replace",
    targetType: "course_pack_item",
    targetId: item.id,
    departmentId: rec.department.id,
    ip: meta.ip,
    details: { pack: rec.pack.id, title: item.title, oldMedia: item.mediaFileId, newMedia: result.media.id, file: result.media.originalName, versions: previous.length + 1 },
  });
  return json(200, { ok: true, itemId: item.id });
}
