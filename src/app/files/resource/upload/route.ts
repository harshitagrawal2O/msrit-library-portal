import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { requestMeta, sameOrigin } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";
import { dirs } from "@/lib/storage";
import { getDepartment } from "@/lib/accounts/queries";
import { isUuid } from "@/lib/accounts/result";
import { acceptUpload, backWithNotice, safeBack } from "@/lib/accounts/uploads";
import { newShortId } from "@/lib/accounts/short-id";

/**
 * HOD-2: upload a syllabus, question paper, lab manual or other file into a department, or replace the file of an existing
 * resource (the old file is kept in previous_files). Multipart form post; the checks run here on the server:
 * session, department scope (can.manageResources), type, size, magic bytes, virus scan, audit.
 */
const metaSchema = z.object({
  title: z.string().trim().min(2, "Give the file a title.").max(160, "The title is too long (160 letters at most)."),
  type: z.enum(["syllabus", "question_paper", "lab_manual", "other"], { error: "Choose what kind of file this is." }),
  semester: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(1).max(8).nullable()),
  visibility: z.enum(["everyone", "campus", "staff"], { error: "Choose who can see the file." }),
});

export async function POST(req: Request) {
  const fallback = "/dashboard";
  if (!sameOrigin(req)) return new Response("Forbidden", { status: 403 });
  const actor = await getActor();
  if (!actor || actor.user.mustChangePassword) return new Response("Please sign in.", { status: 401 });

  const fd = await req.formData();
  const back = safeBack(fd.get("back"), fallback);
  const fail = (msg: string) => backWithNotice(req, back, "error", msg);

  const resourceIdRaw = String(fd.get("resourceId") ?? "");
  const db = await getDb();
  let existing: typeof schema.resources.$inferSelect | undefined;
  let departmentId: string;
  if (resourceIdRaw) {
    if (!isUuid(resourceIdRaw)) return fail("That file was not found.");
    [existing] = await db.select().from(schema.resources).where(eq(schema.resources.id, resourceIdRaw)).limit(1);
    if (!existing || existing.deletedAt) return fail("That file was not found.");
    departmentId = existing.departmentId; // scope comes from the stored resource, never from the form
  } else {
    departmentId = String(fd.get("departmentId") ?? "");
    if (!isUuid(departmentId)) return fail("Choose the department.");
  }
  if (!can.manageResources(actor, departmentId)) return new Response("Forbidden", { status: 403 });
  const dept = await getDepartment(departmentId);
  if (!dept) return fail("That department was not found.");
  if (dept.status === "archived") return fail("This department is archived, so files cannot be added.");

  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a file to upload.");

  let meta: z.infer<typeof metaSchema> | undefined;
  if (!existing) {
    const parsed = metaSchema.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Please check the form.");
    meta = parsed.data;
  }

  const [allowedTypes, maxMb] = await Promise.all([getSetting("upload.allowedTypes"), getSetting("upload.maxMb")]);
  const up = await acceptUpload({
    file,
    relDir: dirs.departmentResources(dept.code),
    prefix: `${existing?.type ?? meta!.type}-${newShortId()}`,
    kind: "resource",
    departmentId: dept.id,
    actorId: actor.id,
    allowedTypes,
    maxMb,
    meta: await requestMeta(),
  });
  if (!up.ok) return fail(up.error);
  const ip = (await requestMeta()).ip;

  if (existing) {
    const previous = Array.isArray(existing.previousFiles) ? (existing.previousFiles as unknown[]) : [];
    await db
      .update(schema.resources)
      .set({ mediaFileId: up.media.id, previousFiles: [...previous, { mediaFileId: existing.mediaFileId, replacedAt: new Date().toISOString() }] })
      .where(and(eq(schema.resources.id, existing.id)));
    await audit({ actor, action: "resource.replace", targetType: "resource", targetId: existing.id, departmentId: dept.id, details: { title: existing.title, file: up.media.originalName }, ip });
    return backWithNotice(req, back, "ok", `The file of "${existing.title}" was replaced. The earlier file is kept.`);
  }
  const [row] = await db
    .insert(schema.resources)
    .values({ departmentId: dept.id, title: meta!.title, type: meta!.type, semester: meta!.semester, visibility: meta!.visibility, mediaFileId: up.media.id, createdBy: actor.id })
    .returning();
  await audit({ actor, action: "resource.create", targetType: "resource", targetId: row.id, departmentId: dept.id, details: { title: row.title, type: row.type, visibility: row.visibility, file: up.media.originalName }, ip });
  return backWithNotice(req, back, "ok", `"${row.title}" was uploaded.`);
}
