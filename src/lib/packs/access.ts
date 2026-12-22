import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { assignedSubjectIds } from "@/lib/auth/guards";
import { can, inDept, isLibrarian, type Actor } from "@/lib/permissions";
import { currentAcademicYear, getSetting } from "@/lib/settings";
import { ipInAnyCidr } from "./cidr";
import type { ViewerFacts } from "./visibility";

export type PackRow = typeof schema.coursePacks.$inferSelect;
export type SubjectRow = typeof schema.subjects.$inferSelect;
export type ItemRow = typeof schema.coursePackItems.$inferSelect;
export type MediaRow = typeof schema.mediaFiles.$inferSelect;
export type PackRecord = { pack: PackRow; subject: SubjectRow; department: { id: string; name: string; code: string; slug: string } };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** A pack (not removed) with its subject and department, or null. */
export async function loadPack(packId: string): Promise<PackRecord | null> {
  if (!isUuid(packId)) return null;
  const db = await getDb();
  const [row] = await db
    .select({
      pack: schema.coursePacks,
      subject: schema.subjects,
      department: { id: schema.departments.id, name: schema.departments.name, code: schema.departments.code, slug: schema.departments.slug },
    })
    .from(schema.coursePacks)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.coursePacks.subjectId))
    .innerJoin(schema.departments, eq(schema.departments.id, schema.subjects.departmentId))
    .where(and(eq(schema.coursePacks.id, packId), isNull(schema.coursePacks.deletedAt)))
    .limit(1);
  return row ?? null;
}

export type PackRights = {
  /** Staff assigned to this subject in the pack's academic year. */
  assigned: boolean;
  /** Sees it in the dashboard (librarian, HOD of the department, assigned staff). */
  view: boolean;
  /** Add, replace, rename, hide, remove and reorder items. False for every role once the pack is archived. */
  edit: boolean;
  /** Pack settings: title, description, visibility, archive state, remove the pack. Librarian only. */
  manage: boolean;
};

/** Every rule for what an actor may do in one pack. Server actions and route handlers call this, never the browser. */
export async function packRights(actor: Actor | null, rec: PackRecord): Promise<PackRights> {
  if (!actor) return { assigned: false, view: false, edit: false, manage: false };
  const { pack, subject, department } = rec;
  const assigned = actor.role === "staff" ? (await assignedSubjectIds(actor.id, pack.academicYear)).has(subject.id) : false;
  const view = can.viewCoursePack(actor, department.id, assigned);
  let edit = false;
  if (!pack.archived) {
    if (isLibrarian(actor)) edit = true;
    else if (can.uploadMaterial(actor, assigned)) edit = pack.academicYear === (await currentAcademicYear());
  }
  return { assigned, view, edit, manage: can.manageCoursePacks(actor) };
}

/** Facts about a viewer for the visibility decision. `ip` comes from the request (see request-meta). */
export async function viewerFacts(actor: Actor | null, rec: PackRecord | null, ip: string | null): Promise<ViewerFacts> {
  let privileged = false;
  if (actor && rec) {
    if (isLibrarian(actor)) privileged = true;
    else if (actor.role === "hod") privileged = inDept(actor, rec.department.id);
    else if (actor.role === "staff") privileged = (await packRights(actor, rec)).assigned;
  }
  const cidrs = await getSetting("campus.cidrs");
  return { privileged, signedIn: !!actor, onCampusNetwork: ipInAnyCidr(ip, cidrs) };
}

/** Names of staff teaching the subject in the pack's year (shown on the public page). */
export async function packStaffNames(subjectId: string, year: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ name: schema.users.name })
    .from(schema.staffAssignments)
    .innerJoin(schema.users, eq(schema.users.id, schema.staffAssignments.userId))
    .where(
      and(
        eq(schema.staffAssignments.subjectId, subjectId),
        eq(schema.staffAssignments.academicYear, year),
        isNull(schema.staffAssignments.deletedAt),
        isNull(schema.users.deletedAt),
        eq(schema.users.status, "active"),
      ),
    );
  return [...new Set(rows.map((r) => r.name))].sort();
}
