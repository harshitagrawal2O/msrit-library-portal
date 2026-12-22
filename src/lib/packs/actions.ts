"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { COURSE_PACK_SECTIONS } from "@/db/schema";
import { audit } from "@/lib/audit";
import { assignedSubjectIds, ensure, requireActor } from "@/lib/auth/guards";
import { can, isLibrarian } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { currentAcademicYear } from "@/lib/settings";
import { isUuid, loadPack, packRights, type PackRecord } from "./access";
import { validYearLabel } from "./constants";
import type { ActionState } from "./types";
import { ensurePack } from "./write";

const uuid = z.string().refine(isUuid, "Invalid id");
const visibilityEnum = z.enum(["public", "campus", "hidden"]);
const text = (max: number) => z.string().trim().max(max);

const ipNow = async () => (await requestMeta()).ip;
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Please check the form and try again.";

function refresh(packId?: string) {
  revalidatePath("/dashboard/librarian/course-packs");
  revalidatePath("/dashboard/staff/material");
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/hod/course-packs");
  revalidatePath("/course-packs");
  if (packId) {
    revalidatePath(`/dashboard/librarian/course-packs/${packId}`);
    revalidatePath(`/dashboard/staff/material/${packId}`);
    revalidatePath(`/dashboard/hod/course-packs/${packId}`);
    revalidatePath(`/course-packs/${packId}`);
  }
}

// ── pack level (librarian) ───────────────────────────────────────

const createSchema = z.object({
  subjectId: uuid,
  academicYear: z.string().refine(validYearLabel, "Choose an academic year such as 2026-27."),
  title: text(200).optional(),
  visibility: visibilityEnum,
});

export async function createPackAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await requireActor();
  ensure(can.manageCoursePacks(actor));
  const parsed = createSchema.safeParse({
    subjectId: form.get("subjectId"),
    academicYear: form.get("academicYear"),
    title: String(form.get("title") ?? ""),
    visibility: form.get("visibility") ?? "campus",
  });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const db = await getDb();
  const [subject] = await db.select({ id: schema.subjects.id }).from(schema.subjects).where(and(eq(schema.subjects.id, parsed.data.subjectId), isNull(schema.subjects.deletedAt))).limit(1);
  if (!subject) return { error: "Choose a subject from the list." };
  const { pack, created } = await ensurePack({
    subjectId: parsed.data.subjectId,
    year: parsed.data.academicYear,
    actor,
    title: parsed.data.title || undefined,
    visibility: parsed.data.visibility,
  });
  if (!created) return { error: "This subject already has a course pack for that year. Open it from the list below." };
  refresh(pack.id);
  redirect(`/dashboard/librarian/course-packs/${pack.id}`);
}

const updateSchema = z.object({
  packId: uuid,
  title: text(200).min(1, "Enter a title for the pack."),
  description: text(2000),
  visibility: visibilityEnum,
});

export async function updatePackAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const parsed = updateSchema.safeParse({
    packId: form.get("packId"),
    title: form.get("title"),
    description: String(form.get("description") ?? ""),
    visibility: form.get("visibility"),
  });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const rec = await loadPack(parsed.data.packId);
  if (!rec) notFound();
  const rights = await packRights(actor, rec);
  ensure(rights.manage);
  if (rec.pack.archived) return { error: "This pack is archived and read only. Restore it first to make changes." };
  const db = await getDb();
  await db
    .update(schema.coursePacks)
    .set({ title: parsed.data.title, description: parsed.data.description || null, visibility: parsed.data.visibility })
    .where(eq(schema.coursePacks.id, rec.pack.id));
  await audit({
    actor,
    ip: await ipNow(),
    action: "pack.update",
    targetType: "course_pack",
    targetId: rec.pack.id,
    departmentId: rec.department.id,
    details: { title: parsed.data.title, visibility: parsed.data.visibility, visibilityBefore: rec.pack.visibility },
  });
  refresh(rec.pack.id);
  return { ok: "Saved." };
}

export async function setArchivedAction(packId: string, archived: boolean): Promise<ActionState> {
  const actor = await requireActor();
  const rec = await loadPack(packId);
  if (!rec) notFound();
  ensure((await packRights(actor, rec)).manage);
  const db = await getDb();
  await db.update(schema.coursePacks).set({ archived }).where(eq(schema.coursePacks.id, rec.pack.id));
  await audit({
    actor,
    ip: await ipNow(),
    action: archived ? "pack.archive" : "pack.restore",
    targetType: "course_pack",
    targetId: rec.pack.id,
    departmentId: rec.department.id,
    details: { year: rec.pack.academicYear },
  });
  refresh(rec.pack.id);
  return { ok: archived ? "The pack is archived and read only." : "The pack is open for changes again." };
}

export async function deletePackAction(packId: string): Promise<ActionState> {
  const actor = await requireActor();
  const rec = await loadPack(packId);
  if (!rec) notFound();
  ensure((await packRights(actor, rec)).manage);
  if (rec.pack.archived) return { error: "Archived packs are read only. Restore the pack first if you really need to remove it." };
  const db = await getDb();
  const now = new Date();
  await db.update(schema.coursePackItems).set({ deletedAt: now }).where(and(eq(schema.coursePackItems.coursePackId, rec.pack.id), isNull(schema.coursePackItems.deletedAt)));
  await db.update(schema.coursePacks).set({ deletedAt: now }).where(eq(schema.coursePacks.id, rec.pack.id));
  await audit({
    actor,
    ip: await ipNow(),
    action: "pack.delete",
    targetType: "course_pack",
    targetId: rec.pack.id,
    departmentId: rec.department.id,
    details: { subject: rec.subject.code, year: rec.pack.academicYear },
  });
  refresh(rec.pack.id);
  redirect("/dashboard/librarian/course-packs");
}

// ── staff creates the empty pack for their own subject ───────────

export async function staffCreatePackAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const subjectId = form.get("subjectId");
  if (!isUuid(subjectId)) return { error: "Choose a subject." };
  const year = await currentAcademicYear();
  const assigned = (await assignedSubjectIds(actor.id, year)).has(subjectId);
  ensure(can.uploadMaterial(actor, assigned) && actor.role === "staff");
  const { pack } = await ensurePack({ subjectId, year, actor, visibility: "campus" });
  refresh(pack.id);
  redirect(`/dashboard/staff/material/${pack.id}`);
}

// ── items ────────────────────────────────────────────────────────

/** Load an item with its pack and make sure this actor may change it. Anything else is a 404 or 403. */
async function editableItem(itemId: string) {
  const actor = await requireActor();
  if (!isUuid(itemId)) notFound();
  const db = await getDb();
  const [item] = await db.select().from(schema.coursePackItems).where(and(eq(schema.coursePackItems.id, itemId), isNull(schema.coursePackItems.deletedAt))).limit(1);
  if (!item) notFound();
  const rec = await loadPack(item.coursePackId);
  if (!rec) notFound();
  const rights = await packRights(actor, rec);
  ensure(rights.edit);
  // student work is added and managed by the librarian only
  ensure(isLibrarian(actor) || (item.section !== "sample_answers" && item.source !== "submission"));
  return { actor, item, rec, db };
}

const itemEditSchema = z.object({
  itemId: uuid,
  title: text(200).min(1, "Enter a name for the file."),
  unit: text(40).optional(),
  fileType: text(40).optional(),
  showUsn: z.boolean().optional(),
});

export async function updateItemAction(input: z.input<typeof itemEditSchema>): Promise<ActionState> {
  const parsed = itemEditSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { actor, item, rec, db } = await editableItem(parsed.data.itemId);
  const patch: Partial<typeof schema.coursePackItems.$inferInsert> = {
    title: parsed.data.title,
    unit: parsed.data.unit || null,
    fileType: parsed.data.fileType || null,
  };
  if (isLibrarian(actor) && item.section === "sample_answers" && parsed.data.showUsn !== undefined) patch.showUsn = parsed.data.showUsn;
  await db.update(schema.coursePackItems).set(patch).where(eq(schema.coursePackItems.id, item.id));
  await audit({
    actor,
    ip: await ipNow(),
    action: patch.title !== item.title ? "item.rename" : "item.edit",
    targetType: "course_pack_item",
    targetId: item.id,
    departmentId: rec.department.id,
    details: { pack: rec.pack.id, before: { title: item.title, unit: item.unit, fileType: item.fileType, showUsn: item.showUsn }, after: patch },
  });
  refresh(rec.pack.id);
  return { ok: "Saved." };
}

export async function setItemVisibleAction(itemId: string, visible: boolean): Promise<ActionState> {
  const { actor, item, rec, db } = await editableItem(itemId);
  await db.update(schema.coursePackItems).set({ visible: !!visible }).where(eq(schema.coursePackItems.id, item.id));
  await audit({
    actor,
    ip: await ipNow(),
    action: visible ? "item.show" : "item.hide",
    targetType: "course_pack_item",
    targetId: item.id,
    departmentId: rec.department.id,
    details: { pack: rec.pack.id, title: item.title },
  });
  refresh(rec.pack.id);
  return { ok: visible ? "Shown to readers." : "Hidden from readers." };
}

export async function removeItemAction(itemId: string): Promise<ActionState> {
  const { actor, item, rec, db } = await editableItem(itemId);
  await db.update(schema.coursePackItems).set({ deletedAt: new Date() }).where(eq(schema.coursePackItems.id, item.id));
  await audit({
    actor,
    ip: await ipNow(),
    action: "item.remove",
    targetType: "course_pack_item",
    targetId: item.id,
    departmentId: rec.department.id,
    details: { pack: rec.pack.id, title: item.title, section: item.section },
  });
  refresh(rec.pack.id);
  return { ok: "Removed. The file is kept on the server for the library." };
}

const reorderSchema = z.object({ packId: uuid, section: z.enum(COURSE_PACK_SECTIONS), orderedIds: z.array(uuid).max(500) });

export async function reorderItemsAction(input: z.input<typeof reorderSchema>): Promise<ActionState> {
  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const actor = await requireActor();
  const rec: PackRecord | null = await loadPack(parsed.data.packId);
  if (!rec) notFound();
  ensure((await packRights(actor, rec)).edit);
  const db = await getDb();
  const current = await db
    .select({ id: schema.coursePackItems.id })
    .from(schema.coursePackItems)
    .where(and(eq(schema.coursePackItems.coursePackId, rec.pack.id), eq(schema.coursePackItems.section, parsed.data.section), isNull(schema.coursePackItems.deletedAt)));
  const have = new Set(current.map((r) => r.id));
  const ids = parsed.data.orderedIds;
  if (ids.length !== have.size || new Set(ids).size !== ids.length || !ids.every((i) => have.has(i))) {
    return { error: "The list changed while you were working. Reload the page and try again." };
  }
  await db.transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx.update(schema.coursePackItems).set({ order: index }).where(eq(schema.coursePackItems.id, id));
    }
  });
  await audit({
    actor,
    ip: await ipNow(),
    action: "item.reorder",
    targetType: "course_pack",
    targetId: rec.pack.id,
    departmentId: rec.department.id,
    details: { section: parsed.data.section, order: ids },
  });
  refresh(rec.pack.id);
  return { ok: "Order saved." };
}
