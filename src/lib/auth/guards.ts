import "server-only";
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Role } from "@/db/schema";
import { type Actor } from "@/lib/permissions";
import { getCurrentUser, type CurrentUser } from "./session";

export { getCurrentUser };

/** Department scope of a user, loaded once per request. */
export const getActor = cache(async (): Promise<(Actor & { user: CurrentUser }) | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const db = await getDb();
  let departmentIds: string[] = [];
  if (user.role === "hod" && user.departmentId) departmentIds = [user.departmentId];
  if (user.role === "staff") {
    const rows = await db
      .select({ d: schema.departmentMemberships.departmentId })
      .from(schema.departmentMemberships)
      .innerJoin(schema.departments, eq(schema.departments.id, schema.departmentMemberships.departmentId))
      .where(
        and(
          eq(schema.departmentMemberships.userId, user.id),
          isNull(schema.departmentMemberships.disabledAt),
          eq(schema.departments.status, "active"),
        ),
      );
    departmentIds = rows.map((r) => r.d);
  }
  return { id: user.id, name: user.name, role: user.role, departmentIds, user };
});

/** Signed-in user or redirect to the login page. Users who must change their password are sent there first. */
export async function requireActor(opts: { allowPasswordChange?: boolean; next?: string } = {}) {
  const actor = await getActor();
  if (!actor) redirect(`/login${opts.next ? `?next=${encodeURIComponent(opts.next)}` : ""}`);
  if (actor.user.mustChangePassword && !opts.allowPasswordChange) redirect("/account/password");
  return actor;
}

/** Signed in with one of the roles, otherwise a real 403 page (never a blank screen). */
export async function requireRole(roles: Role[], opts: { next?: string } = {}) {
  const actor = await requireActor(opts);
  if (!roles.includes(actor.role)) forbidden();
  return actor;
}

/** Throw a 403 unless the check passes. Use with the `can` functions. */
export function ensure(ok: boolean): asserts ok {
  if (!ok) forbidden();
}

/** Subject ids a staff member teaches in an academic year. */
export async function assignedSubjectIds(userId: string, academicYear: string): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db
    .select({ s: schema.staffAssignments.subjectId })
    .from(schema.staffAssignments)
    .where(
      and(
        eq(schema.staffAssignments.userId, userId),
        eq(schema.staffAssignments.academicYear, academicYear),
        isNull(schema.staffAssignments.deletedAt),
      ),
    );
  return new Set(rows.map((r) => r.s));
}
