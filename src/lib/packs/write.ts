import "server-only";
import { and, eq, isNull, max } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { CoursePackSection } from "@/db/schema";
import { audit } from "@/lib/audit";
import type { Actor } from "@/lib/permissions";
import type { ItemRow, MediaRow, PackRecord, PackRow } from "./access";

/** Next display position at the end of a section. */
export async function nextOrder(packId: string, section: CoursePackSection): Promise<number> {
  const db = await getDb();
  const [r] = await db
    .select({ m: max(schema.coursePackItems.order) })
    .from(schema.coursePackItems)
    .where(and(eq(schema.coursePackItems.coursePackId, packId), eq(schema.coursePackItems.section, section), isNull(schema.coursePackItems.deletedAt)));
  return (r?.m ?? -1) + 1;
}

export async function insertItem(opts: {
  actor: Pick<Actor, "id">;
  rec: PackRecord;
  section: CoursePackSection;
  title: string;
  media: MediaRow;
  source: "librarian" | "staff" | "submission";
  unit?: string | null;
  fileType?: string | null;
  submissionId?: string | null;
  usn?: string | null;
  showUsn?: boolean;
}): Promise<ItemRow> {
  const db = await getDb();
  const [item] = await db
    .insert(schema.coursePackItems)
    .values({
      coursePackId: opts.rec.pack.id,
      section: opts.section,
      title: opts.title,
      order: await nextOrder(opts.rec.pack.id, opts.section),
      mediaFileId: opts.media.id,
      source: opts.source,
      visible: true,
      unit: opts.unit || null,
      fileType: opts.fileType || null,
      submissionId: opts.submissionId ?? null,
      usn: opts.usn ?? null,
      showUsn: opts.showUsn ?? false,
      createdBy: opts.actor.id,
    })
    .returning();
  return item;
}

/** Create a pack for a subject and year, or return the one that exists. A removed pack for the same subject and year is brought back empty (the table allows one row per subject and year). */
export async function ensurePack(opts: {
  subjectId: string;
  year: string;
  actor?: Pick<Actor, "id" | "name">;
  title?: string;
  description?: string | null;
  visibility?: "public" | "campus" | "hidden";
}): Promise<{ pack: PackRow; created: boolean }> {
  const db = await getDb();
  const [subject] = await db.select().from(schema.subjects).where(and(eq(schema.subjects.id, opts.subjectId), isNull(schema.subjects.deletedAt))).limit(1);
  if (!subject) throw new Error("Subject not found");
  const find = async () =>
    (await db.select().from(schema.coursePacks).where(and(eq(schema.coursePacks.subjectId, opts.subjectId), eq(schema.coursePacks.academicYear, opts.year))).limit(1))[0];

  let existing = await find();
  let created = false;
  let restored = false;
  if (existing?.deletedAt) {
    [existing] = await db
      .update(schema.coursePacks)
      .set({ deletedAt: null, archived: false, title: opts.title ?? subject.name, description: opts.description ?? null, visibility: opts.visibility ?? "campus" })
      .where(eq(schema.coursePacks.id, existing.id))
      .returning();
    created = restored = true;
  } else if (!existing) {
    const [row] = await db
      .insert(schema.coursePacks)
      .values({
        subjectId: opts.subjectId,
        academicYear: opts.year,
        title: opts.title ?? subject.name,
        description: opts.description ?? null,
        visibility: opts.visibility ?? "campus",
        createdBy: opts.actor?.id,
      })
      .onConflictDoNothing()
      .returning();
    existing = row ?? (await find());
    created = !!row;
  }
  if (created && opts.actor) {
    await audit({
      actor: opts.actor,
      action: "pack.create",
      targetType: "course_pack",
      targetId: existing.id,
      departmentId: subject.departmentId,
      details: { subject: subject.code, year: opts.year, visibility: existing.visibility, restored },
    });
  }
  return { pack: existing, created };
}
