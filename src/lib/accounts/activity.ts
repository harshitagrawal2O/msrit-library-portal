import "server-only";
import { and, desc, eq, gte, ilike, inArray, lt, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { auditScope, type Actor } from "@/lib/permissions";

export type ActivityFilters = {
  from?: string; // YYYY-MM-DD, India time
  to?: string;
  action?: string;
  actor?: string;
  departmentId?: string;
};

export const PAGE_SIZE = 50;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The start of a calendar day in India (UTC+5:30), as a Date. */
const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`);

/** Where clause for the rows this actor may see, plus their filters. The scope comes from auditScope(), never from the request. */
export function activityWhere(actor: Actor, f: ActivityFilters): SQL | undefined {
  const scope = auditScope(actor);
  const parts: (SQL | undefined)[] = [];
  if (scope.kind === "dept") parts.push(scope.departmentIds.length ? inArray(schema.auditLog.departmentId, scope.departmentIds) : sql`false`);
  if (scope.kind === "own") parts.push(eq(schema.auditLog.actorUserId, scope.userId));
  if (f.from && DAY.test(f.from) && !Number.isNaN(dayStart(f.from).getTime())) parts.push(gte(schema.auditLog.at, dayStart(f.from)));
  if (f.to && DAY.test(f.to) && !Number.isNaN(dayStart(f.to).getTime())) parts.push(lt(schema.auditLog.at, new Date(dayStart(f.to).getTime() + 24 * 3600 * 1000)));
  if (f.action) parts.push(ilike(schema.auditLog.action, `${escapeLike(f.action)}%`));
  if (f.actor) parts.push(ilike(schema.auditLog.actorLabel, `%${escapeLike(f.actor.slice(0, 80))}%`));
  // the department filter narrows further; for a HOD it can never widen beyond their own department (scope above)
  if (f.departmentId && /^[0-9a-f-]{36}$/i.test(f.departmentId)) parts.push(eq(schema.auditLog.departmentId, f.departmentId));
  return and(...parts);
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function queryActivity(actor: Actor, f: ActivityFilters, page: number) {
  const db = await getDb();
  const where = activityWhere(actor, f);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.auditLog).where(where);
  const rows = await db
    .select()
    .from(schema.auditLog)
    .where(where)
    .orderBy(desc(schema.auditLog.at))
    .limit(PAGE_SIZE)
    .offset(Math.max(0, page - 1) * PAGE_SIZE);
  return { rows, total: n };
}

/** Action names present in the rows this actor may see, for the filter list. */
export async function visibleActions(actor: Actor): Promise<string[]> {
  const db = await getDb();
  const rows = await db.selectDistinct({ a: schema.auditLog.action }).from(schema.auditLog).where(activityWhere(actor, {})).orderBy(schema.auditLog.action);
  return rows.map((r) => r.a);
}

/** Departments a person may filter by: all for the librarian, own for a HOD. Staff see only their own actions, so none. */
export async function visibleDepartments(actor: Actor) {
  const scope = auditScope(actor);
  if (scope.kind === "own") return [];
  const db = await getDb();
  const rows = await db.select({ id: schema.departments.id, name: schema.departments.name, code: schema.departments.code }).from(schema.departments).orderBy(schema.departments.name);
  return scope.kind === "all" ? rows : rows.filter((r) => scope.departmentIds.includes(r.id));
}

export const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.reset_requested": "Asked for a password reset",
  "auth.password_reset": "Chose a new password from a reset link",
  "auth.account_setup": "Finished account setup",
  "auth.password_changed": "Changed own password",
  "department.create": "Created a department",
  "department.rename": "Renamed a department",
  "department.archive": "Archived a department",
  "department.unarchive": "Made a department active again",
  "hod.invite": "Gave head of department access",
  "hod.disable": "Revoked head of department access",
  "hod.enable": "Restored head of department access",
  "hod.reset": "Forced a password reset (HOD)",
  "hod.resend_invite": "Resent a HOD invite",
  "hod.move_out": "Moved the HOD login away from a person",
  "librarian.invite": "Created a librarian account",
  "librarian.disable": "Switched off a librarian account",
  "librarian.enable": "Switched on a librarian account",
  "librarian.reset": "Forced a password reset (librarian)",
  "librarian.resend_invite": "Resent a librarian invite",
  "staff.invite": "Created a staff login",
  "staff.disable": "Switched off a staff login",
  "staff.enable": "Switched on a staff login",
  "staff.reset": "Forced a password reset (staff)",
  "staff.resend_invite": "Resent a staff invite",
  "staff.add_membership": "Added existing staff to a department",
  "staff.disable_membership": "Switched staff off in one department",
  "staff.enable_membership": "Switched staff on in one department",
  "staff.assign_subject": "Assigned a subject to staff",
  "staff.remove_assignment": "Removed a subject from staff",
  "subject.create": "Added a subject",
  "subject.update": "Edited a subject",
  "subject.delete": "Removed a subject",
  "resource.create": "Uploaded a department file",
  "resource.replace": "Replaced a department file",
  "resource.update": "Edited a department file",
  "resource.delete": "Removed a department file",
  "hod_request.create": "Sent a request to the librarian",
  "hod_request.update": "Updated a request from a HOD",
  "academic_year.rollover": "Started a new academic year",
  "settings.update": "Changed system settings",
  "audit.export": "Downloaded the activity log",
};
export const actionLabel = (a: string) => ACTION_LABELS[a] ?? a;

/** One CSV cell. Cells that start with = + - @ are prefixed with a quote so a spreadsheet never runs them as a formula. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
