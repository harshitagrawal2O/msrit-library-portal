import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import type { CoursePackSection } from "@/db/schema";
import type { ItemView, PreviousFile } from "./types";

/** Items of one pack, in section and display order. Removed items are never returned. */
export async function packItems(packId: string, opts: { onlyVisible?: boolean } = {}): Promise<ItemView[]> {
  const db = await getDb();
  const uploader = alias(schema.users, "uploader");
  const adder = alias(schema.users, "adder");
  const rows = await db
    .select({ item: schema.coursePackItems, media: schema.mediaFiles, uploader: uploader.name, adder: adder.name })
    .from(schema.coursePackItems)
    .leftJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.coursePackItems.mediaFileId))
    .leftJoin(uploader, eq(uploader.id, schema.mediaFiles.uploadedBy))
    .leftJoin(adder, eq(adder.id, schema.coursePackItems.createdBy))
    .where(
      and(
        eq(schema.coursePackItems.coursePackId, packId),
        isNull(schema.coursePackItems.deletedAt),
        opts.onlyVisible ? eq(schema.coursePackItems.visible, true) : undefined,
      ),
    )
    .orderBy(asc(schema.coursePackItems.order), asc(schema.coursePackItems.createdAt));
  return rows.map(({ item, media, uploader: up, adder: ad }) => ({
    id: item.id,
    section: item.section,
    title: item.title,
    order: item.order,
    visible: item.visible,
    unit: item.unit,
    fileType: item.fileType,
    source: item.source,
    showUsn: item.showUsn,
    usn: item.usn,
    fileName: media?.originalName ?? "",
    mimeType: media?.mimeType ?? "",
    sizeBytes: media?.sizeBytes ?? 0,
    uploadedBy: up ?? (item.source === "submission" ? "Student submission" : "Unknown"),
    uploadedAt: (media?.createdAt ?? item.createdAt).toISOString(),
    addedBy: ad ?? up ?? "Unknown",
    previous: Array.isArray(item.previousFiles) ? (item.previousFiles as PreviousFile[]) : [],
  }));
}

export function groupBySection<T extends { section: CoursePackSection }>(items: T[], sections: readonly CoursePackSection[]) {
  return sections.map((key) => ({ key, items: items.filter((i) => i.section === key) }));
}

export type PackListFilters = {
  year?: string;
  departmentId?: string;
  departmentIds?: string[]; // HOD scope: never trusted from the client
  subjectIds?: string[]; // staff scope
  semester?: number;
  q?: string;
  visibilities?: ("public" | "campus" | "hidden")[];
  archived?: boolean;
};

export type PackListRow = {
  id: string;
  title: string;
  academicYear: string;
  visibility: "public" | "campus" | "hidden";
  archived: boolean;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  semester: number;
  scheme: string;
  departmentId: string;
  departmentName: string;
  departmentCode: string;
  itemCount: number;
  hiddenCount: number;
  updatedAt: Date;
};

/** Packs with their subject, department and file counts. Removed packs and removed items are excluded. */
export async function listPackRows(f: PackListFilters = {}): Promise<PackListRow[]> {
  const db = await getDb();
  if ((f.departmentIds && f.departmentIds.length === 0) || (f.subjectIds && f.subjectIds.length === 0)) return [];
  const q = f.q?.trim();
  const rows = await db
    .select({
      id: schema.coursePacks.id,
      title: schema.coursePacks.title,
      academicYear: schema.coursePacks.academicYear,
      visibility: schema.coursePacks.visibility,
      archived: schema.coursePacks.archived,
      updatedAt: schema.coursePacks.updatedAt,
      subjectId: schema.subjects.id,
      subjectName: schema.subjects.name,
      subjectCode: schema.subjects.code,
      semester: schema.subjects.semester,
      scheme: schema.subjects.scheme,
      departmentId: schema.departments.id,
      departmentName: schema.departments.name,
      departmentCode: schema.departments.code,
      itemCount: sql<number>`(select count(*) from ${schema.coursePackItems} i where i.course_pack_id = ${schema.coursePacks.id} and i.deleted_at is null)`.mapWith(Number),
      hiddenCount: sql<number>`(select count(*) from ${schema.coursePackItems} i where i.course_pack_id = ${schema.coursePacks.id} and i.deleted_at is null and i.visible = false)`.mapWith(Number),
    })
    .from(schema.coursePacks)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.coursePacks.subjectId))
    .innerJoin(schema.departments, eq(schema.departments.id, schema.subjects.departmentId))
    .where(
      and(
        isNull(schema.coursePacks.deletedAt),
        f.year ? eq(schema.coursePacks.academicYear, f.year) : undefined,
        f.departmentId ? eq(schema.subjects.departmentId, f.departmentId) : undefined,
        f.departmentIds ? inArray(schema.subjects.departmentId, f.departmentIds) : undefined,
        f.subjectIds ? inArray(schema.subjects.id, f.subjectIds) : undefined,
        f.semester ? eq(schema.subjects.semester, f.semester) : undefined,
        f.visibilities ? inArray(schema.coursePacks.visibility, f.visibilities) : undefined,
        f.archived !== undefined ? eq(schema.coursePacks.archived, f.archived) : undefined,
        q ? ilike(schema.subjects.name, `%${q.replace(/[%_\\]/g, "\\$&")}%`) : undefined,
      ),
    )
    .orderBy(desc(schema.coursePacks.academicYear), asc(schema.departments.code), asc(schema.subjects.semester), asc(schema.subjects.name));
  return rows;
}

export async function packYears(): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .selectDistinct({ y: schema.coursePacks.academicYear })
    .from(schema.coursePacks)
    .where(isNull(schema.coursePacks.deletedAt))
    .orderBy(desc(schema.coursePacks.academicYear));
  return rows.map((r) => r.y);
}

export async function countItems(packId: string): Promise<number> {
  const db = await getDb();
  const [r] = await db
    .select({ n: count() })
    .from(schema.coursePackItems)
    .where(and(eq(schema.coursePackItems.coursePackId, packId), isNull(schema.coursePackItems.deletedAt)));
  return r?.n ?? 0;
}
