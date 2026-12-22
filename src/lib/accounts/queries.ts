import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { currentAcademicYear } from "@/lib/settings";
import { isUuid } from "./result";

export type DepartmentRow = typeof schema.departments.$inferSelect;

export async function listDepartments(opts: { includeArchived?: boolean } = {}): Promise<DepartmentRow[]> {
  const db = await getDb();
  return db
    .select()
    .from(schema.departments)
    .where(opts.includeArchived ? isNull(schema.departments.deletedAt) : and(isNull(schema.departments.deletedAt), eq(schema.departments.status, "active")))
    .orderBy(asc(schema.departments.name));
}

export async function getDepartment(id: string): Promise<DepartmentRow | null> {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db.select().from(schema.departments).where(and(eq(schema.departments.id, id), isNull(schema.departments.deletedAt))).limit(1);
  return row ?? null;
}

/** Subjects of a department that were not deleted, ordered by semester then code. For staff assignment, course packs and requests. */
export async function listActiveSubjects(departmentId: string, opts: { semester?: number } = {}) {
  const db = await getDb();
  return db
    .select()
    .from(schema.subjects)
    .where(
      and(
        eq(schema.subjects.departmentId, departmentId),
        isNull(schema.subjects.deletedAt),
        opts.semester ? eq(schema.subjects.semester, opts.semester) : undefined,
      ),
    )
    .orderBy(asc(schema.subjects.semester), asc(schema.subjects.code));
}

export type DepartmentStaff = {
  id: string;
  name: string;
  email: string;
  status: "invited" | "active" | "disabled";
  /** The membership of this department is switched off (the person may still work in another department). */
  membershipDisabled: boolean;
  lastLoginAt: Date | null;
};

/** Staff users who belong to a department. By default only memberships that are switched on. */
export async function staffForDepartment(departmentId: string, opts: { includeDisabled?: boolean } = {}): Promise<DepartmentStaff[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      status: schema.users.status,
      disabledAt: schema.departmentMemberships.disabledAt,
      lastLoginAt: schema.users.lastLoginAt,
    })
    .from(schema.departmentMemberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.departmentMemberships.userId))
    .where(
      and(
        eq(schema.departmentMemberships.departmentId, departmentId),
        eq(schema.users.role, "staff"),
        isNull(schema.users.deletedAt),
        opts.includeDisabled ? undefined : isNull(schema.departmentMemberships.disabledAt),
      ),
    )
    .orderBy(asc(schema.users.name));
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, status: r.status, membershipDisabled: !!r.disabledAt, lastLoginAt: r.lastLoginAt }));
}

/** The department's HOD account (one per department), or null. */
export async function hodOf(departmentId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.role, "hod"), eq(schema.users.departmentId, departmentId), isNull(schema.users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export type ViewerKind = { signedIn: boolean; campus: boolean; staffOfDepartment: boolean };

/**
 * Resources of a department the viewer may see, for the public department pages. Pass what is known about the viewer:
 * `campus` from isCampusRequest(), `signedIn` and `staffOfDepartment` from getActor(). Links go to /files/resource/<id>.
 */
export async function resourcesForViewer(departmentId: string, viewer: Partial<ViewerKind> = {}) {
  const db = await getDb();
  const allowed: ("everyone" | "campus" | "staff")[] = ["everyone"];
  if (viewer.campus || viewer.signedIn) allowed.push("campus");
  if (viewer.staffOfDepartment) allowed.push("staff");
  const rows = await db
    .select({
      id: schema.resources.id,
      title: schema.resources.title,
      type: schema.resources.type,
      semester: schema.resources.semester,
      visibility: schema.resources.visibility,
      updatedAt: schema.resources.updatedAt,
      fileName: schema.mediaFiles.originalName,
      sizeBytes: schema.mediaFiles.sizeBytes,
    })
    .from(schema.resources)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.resources.mediaFileId))
    .where(and(eq(schema.resources.departmentId, departmentId), isNull(schema.resources.deletedAt), inArray(schema.resources.visibility, allowed)))
    .orderBy(asc(schema.resources.type), desc(schema.resources.updatedAt));
  return rows.map((r) => ({ ...r, href: `/files/resource/${r.id}` }));
}

export const RESOURCE_TYPE_LABEL = { syllabus: "Syllabus", question_paper: "Question paper", lab_manual: "Lab manual", other: "Other" } as const;
export const VISIBILITY_LABEL = { everyone: "Everyone", campus: "Campus only", staff: "Department staff only" } as const;


/** The next academic year label after "2026-27" is "2027-28". */
export async function academicYearChoices(): Promise<string[]> {
  const cur = await currentAcademicYear();
  const m = /^(\d{4})-(\d{2})$/.exec(cur);
  if (!m) return [cur];
  const next = Number(m[1]) + 1;
  return [cur, `${next}-${String((next + 1) % 100).padStart(2, "0")}`];
}
