"use server";

import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { actionContext, emailField, fail, parseForm } from "../action-utils";
import { academicYearChoices, getDepartment } from "../queries";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";
import { createInvitedUser, disableUser, emailInUseMessage, enableUser, findUserByEmail, forceReset, loadUser, resendInvite } from "../users";

const deptId = z.uuid({ error: "Unknown department." });
const userId = z.uuid({ error: "Unknown person." });
const addSchema = z.object({
  departmentId: deptId,
  name: z.string().trim().min(2, "Enter the name of the staff member.").max(120, "That name is too long."),
  email: emailField,
});

/** HOD-3: create a staff login for the department, or add an existing staff login (shared faculty) to it. */
export async function createStaffAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(addSchema, fd);
  if (!p.ok) return fail(p.error);
  ensure(can.manageStaff(actor, p.data.departmentId));
  const dept = await getDepartment(p.data.departmentId);
  if (!dept) return fail("That department was not found.");
  if (dept.status === "archived") return fail("This department is archived.");
  const existing = await findUserByEmail(p.data.email);
  const db = await getDb();
  if (existing) {
    if (existing.role !== "staff" || existing.deletedAt) return fail(emailInUseMessage(existing));
    const [m] = await db
      .select()
      .from(schema.departmentMemberships)
      .where(and(eq(schema.departmentMemberships.userId, existing.id), eq(schema.departmentMemberships.departmentId, dept.id)))
      .limit(1);
    if (m && !m.disabledAt) return fail(`${existing.name} is already a staff member of ${dept.code}.`);
    if (m) {
      await db.update(schema.departmentMemberships).set({ disabledAt: null }).where(and(eq(schema.departmentMemberships.userId, existing.id), eq(schema.departmentMemberships.departmentId, dept.id)));
    } else {
      await db.insert(schema.departmentMemberships).values({ userId: existing.id, departmentId: dept.id, createdBy: actor.id });
    }
    if (existing.status === "disabled") await enableUser({ actor, ip, user: existing, prefix: "staff", departmentId: dept.id });
    await audit({ actor, action: "staff.add_membership", targetType: "user", targetId: existing.id, departmentId: dept.id, details: { name: existing.name, email: existing.email }, ip });
    refresh();
    return { ok: `${existing.name} already had a login, so they were added to ${dept.name}. Their password stays the same.` };
  }
  const { result } = await createInvitedUser({ actor, ip, name: p.data.name, email: p.data.email, role: "staff", departmentId: dept.id, prefix: "staff" });
  refresh();
  return result;
}

const memberSchema = z.object({ departmentId: deptId, userId });

async function member(fd: FormData) {
  const { actor, ip } = await actionContext();
  const p = parseForm(memberSchema, fd);
  if (!p.ok) return { error: p.error } as const;
  ensure(can.manageStaff(actor, p.data.departmentId));
  const dept = await getDepartment(p.data.departmentId);
  if (!dept) return { error: "That department was not found." } as const;
  const user = await loadUser(p.data.userId, "staff");
  if (!user) return { error: "That staff member was not found." } as const;
  const db = await getDb();
  const [m] = await db
    .select()
    .from(schema.departmentMemberships)
    .where(and(eq(schema.departmentMemberships.userId, user.id), eq(schema.departmentMemberships.departmentId, dept.id)))
    .limit(1);
  if (!m) return { error: "That person is not on this department's staff list." } as const;
  return { actor, ip, dept, user, membership: m } as const;
}

async function otherActiveMemberships(userIdValue: string, exceptDept: string) {
  const db = await getDb();
  const rows = await db
    .select({ d: schema.departmentMemberships.departmentId })
    .from(schema.departmentMemberships)
    .innerJoin(schema.departments, eq(schema.departments.id, schema.departmentMemberships.departmentId))
    .where(and(eq(schema.departmentMemberships.userId, userIdValue), isNull(schema.departmentMemberships.disabledAt), eq(schema.departments.status, "active")));
  return rows.filter((r) => r.d !== exceptDept).length;
}

/**
 * Switch a staff member off in this department. A person who works in another department too keeps that access;
 * if this was their only department the whole login is switched off and their sessions end.
 */
export async function disableStaffAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await member(fd);
  if ("error" in t) return fail(t.error);
  const db = await getDb();
  await db
    .update(schema.departmentMemberships)
    .set({ disabledAt: new Date() })
    .where(and(eq(schema.departmentMemberships.userId, t.user.id), eq(schema.departmentMemberships.departmentId, t.dept.id)));
  const others = await otherActiveMemberships(t.user.id, t.dept.id);
  if (others === 0) await disableUser({ actor: t.actor, ip: t.ip, user: t.user, prefix: "staff", departmentId: t.dept.id });
  else await audit({ actor: t.actor, action: "staff.disable_membership", targetType: "user", targetId: t.user.id, departmentId: t.dept.id, details: { name: t.user.name, email: t.user.email }, ip: t.ip });
  refresh();
  return { ok: others === 0 ? `${t.user.name} can no longer sign in.` : `${t.user.name} is switched off for ${t.dept.code}. They still work in their other department.` };
}

export async function enableStaffAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await member(fd);
  if ("error" in t) return fail(t.error);
  const db = await getDb();
  await db
    .update(schema.departmentMemberships)
    .set({ disabledAt: null })
    .where(and(eq(schema.departmentMemberships.userId, t.user.id), eq(schema.departmentMemberships.departmentId, t.dept.id)));
  if (t.user.status === "disabled") await enableUser({ actor: t.actor, ip: t.ip, user: t.user, prefix: "staff", departmentId: t.dept.id });
  else await audit({ actor: t.actor, action: "staff.enable_membership", targetType: "user", targetId: t.user.id, departmentId: t.dept.id, details: { name: t.user.name, email: t.user.email }, ip: t.ip });
  refresh();
  return { ok: `${t.user.name} is switched on again.` };
}

export async function resetStaffPasswordAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await member(fd);
  if ("error" in t) return fail(t.error);
  const r = await forceReset({ actor: t.actor, ip: t.ip, user: t.user, prefix: "staff", departmentId: t.dept.id });
  refresh();
  return r;
}

export async function resendStaffInviteAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await member(fd);
  if ("error" in t) return fail(t.error);
  const r = await resendInvite({ actor: t.actor, ip: t.ip, user: t.user, prefix: "staff", departmentId: t.dept.id });
  refresh();
  return r;
}

const assignSchema = z.object({
  departmentId: deptId,
  userId,
  subjectId: z.uuid({ error: "Choose a subject." }),
  academicYear: z.string().regex(/^\d{4}-\d{2}$/, "Choose the academic year."),
});

export async function assignSubjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await member(fd);
  if ("error" in t) return fail(t.error);
  const p = parseForm(assignSchema, fd);
  if (!p.ok) return fail(p.error);
  if (t.membership.disabledAt) return fail("Switch this person on before assigning subjects.");
  if (!(await academicYearChoices()).includes(p.data.academicYear)) return fail("Choose the current or the next academic year.");
  const db = await getDb();
  const [subject] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, p.data.subjectId)).limit(1);
  if (!subject || subject.deletedAt || subject.departmentId !== t.dept.id) return fail("That subject does not belong to this department.");
  const [row] = await db
    .select()
    .from(schema.staffAssignments)
    .where(and(eq(schema.staffAssignments.userId, t.user.id), eq(schema.staffAssignments.subjectId, subject.id), eq(schema.staffAssignments.academicYear, p.data.academicYear)))
    .limit(1);
  if (row && !row.deletedAt) return fail(`${t.user.name} already teaches ${subject.code} in ${p.data.academicYear}.`);
  if (row) await db.update(schema.staffAssignments).set({ deletedAt: null }).where(eq(schema.staffAssignments.id, row.id));
  else await db.insert(schema.staffAssignments).values({ userId: t.user.id, subjectId: subject.id, academicYear: p.data.academicYear, createdBy: t.actor.id });
  await audit({ actor: t.actor, action: "staff.assign_subject", targetType: "user", targetId: t.user.id, departmentId: t.dept.id, details: { name: t.user.name, subject: subject.code, year: p.data.academicYear }, ip: t.ip });
  refresh();
  return { ok: `${subject.code} assigned to ${t.user.name} for ${p.data.academicYear}.` };
}

const removeSchema = z.object({ id: z.uuid({ error: "Unknown assignment." }) });

export async function removeAssignmentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(removeSchema, fd);
  if (!p.ok) return fail(p.error);
  const db = await getDb();
  const [row] = await db
    .select({ a: schema.staffAssignments, subject: schema.subjects, user: schema.users })
    .from(schema.staffAssignments)
    .innerJoin(schema.subjects, eq(schema.subjects.id, schema.staffAssignments.subjectId))
    .innerJoin(schema.users, eq(schema.users.id, schema.staffAssignments.userId))
    .where(eq(schema.staffAssignments.id, p.data.id))
    .limit(1);
  if (!row || row.a.deletedAt) return fail("That assignment was not found.");
  ensure(can.manageStaff(actor, row.subject.departmentId)); // the department comes from the subject, not from the form
  await db.update(schema.staffAssignments).set({ deletedAt: new Date() }).where(eq(schema.staffAssignments.id, row.a.id));
  await audit({ actor, action: "staff.remove_assignment", targetType: "user", targetId: row.user.id, departmentId: row.subject.departmentId, details: { name: row.user.name, subject: row.subject.code, year: row.a.academicYear }, ip });
  refresh();
  return { ok: `${row.subject.code} was taken off ${row.user.name}.` };
}
