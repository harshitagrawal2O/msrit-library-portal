import "server-only";
import { and, count, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { diskUsage } from "@/lib/storage";
import { diskLevel, readBackupStatus } from "./storage-report";

/** Numbers for the librarian and super admin home pages. */
export async function librarianSummary() {
  const db = await getDb();
  const [[pending], [inProgress], [depts], hods, volume, backup] = await Promise.all([
    db.select({ n: count() }).from(schema.hodRequests).where(and(isNull(schema.hodRequests.deletedAt), eq(schema.hodRequests.status, "open"))),
    db.select({ n: count() }).from(schema.hodRequests).where(and(isNull(schema.hodRequests.deletedAt), eq(schema.hodRequests.status, "in_progress"))),
    db.select({ n: count() }).from(schema.departments).where(and(isNull(schema.departments.deletedAt), eq(schema.departments.status, "active"))),
    db
      .select({ status: schema.users.status, departmentId: schema.users.departmentId })
      .from(schema.users)
      .where(and(eq(schema.users.role, "hod"), isNull(schema.users.deletedAt))),
    diskUsage(),
    readBackupStatus(),
  ]);
  const activeDepts = await db.select({ id: schema.departments.id }).from(schema.departments).where(and(isNull(schema.departments.deletedAt), eq(schema.departments.status, "active")));
  const withHod = new Set(hods.filter((h) => h.status !== "disabled").map((h) => h.departmentId));
  return {
    pendingRequests: pending.n,
    inProgressRequests: inProgress.n,
    departments: depts.n,
    hodsInvited: hods.filter((h) => h.status === "invited").length,
    departmentsWithoutHod: activeDepts.filter((d) => !withHod.has(d.id)).length,
    disk: { ...volume, level: diskLevel(volume.usedPercent) },
    backup,
  };
}
