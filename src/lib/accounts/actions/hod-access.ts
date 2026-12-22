"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { destroyUserSessions } from "@/lib/auth/session";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { actionContext, emailField, fail, parseForm } from "../action-utils";
import { getDepartment, hodOf } from "../queries";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";
import { createInvitedUser, disableUser, emailInUseMessage, enableUser, findUserByEmail, forceReset, resendInvite } from "../users";

const personFields = {
  departmentId: z.uuid({ error: "Unknown department." }),
  name: z.string().trim().min(2, "Enter the name of the person.").max(120, "That name is too long."),
  email: emailField,
};
const giveSchema = z.object(personFields);
const deptOnly = z.object({ departmentId: z.uuid({ error: "Unknown department." }) });

async function scope(fd: FormData) {
  const { actor, ip } = await actionContext();
  ensure(can.manageHodAccess(actor));
  return { actor, ip, fd };
}

/** LIB-1: give access = create the department's HOD login and send the invite. */
export async function giveHodAccessAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await scope(fd);
  const p = parseForm(giveSchema, fd);
  if (!p.ok) return fail(p.error);
  const dept = await getDepartment(p.data.departmentId);
  if (!dept) return fail("That department was not found.");
  if (dept.status === "archived") return fail("This department is archived. Make it active before giving access.");
  if (await hodOf(dept.id)) return fail("This department already has a head of department. Use Move to a different person instead.");
  const existing = await findUserByEmail(p.data.email);
  if (existing) return fail(emailInUseMessage(existing));
  const { result } = await createInvitedUser({ actor, ip, name: p.data.name, email: p.data.email, role: "hod", departmentId: dept.id, prefix: "hod" });
  refresh();
  return result;
}

async function currentHod(fd: FormData) {
  const s = await scope(fd);
  const p = parseForm(deptOnly, fd);
  if (!p.ok) return { error: p.error } as const;
  const dept = await getDepartment(p.data.departmentId);
  if (!dept) return { error: "That department was not found." } as const;
  const user = await hodOf(dept.id);
  if (!user) return { error: "This department has no head of department yet." } as const;
  return { ...s, dept, user } as const;
}

/** Revoke: the login is switched off and every session ends. Staff and content stay. */
export async function revokeHodAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await currentHod(fd);
  if ("error" in t) return fail(t.error);
  await disableUser({ actor: t.actor, ip: t.ip, user: t.user, prefix: "hod", departmentId: t.dept.id });
  refresh();
  return { ok: `${t.user.name} can no longer sign in as head of ${t.dept.code}. Staff and files of the department are untouched.` };
}

export async function restoreHodAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await currentHod(fd);
  if ("error" in t) return fail(t.error);
  await enableUser({ actor: t.actor, ip: t.ip, user: t.user, prefix: "hod", departmentId: t.dept.id });
  refresh();
  return { ok: `${t.user.name} has access again.` };
}

export async function resendHodInviteAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await currentHod(fd);
  if ("error" in t) return fail(t.error);
  const r = await resendInvite({ actor: t.actor, ip: t.ip, user: t.user, prefix: "hod", departmentId: t.dept.id });
  refresh();
  return r;
}

export async function resetHodPasswordAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const t = await currentHod(fd);
  if ("error" in t) return fail(t.error);
  const r = await forceReset({ actor: t.actor, ip: t.ip, user: t.user, prefix: "hod", departmentId: t.dept.id });
  refresh();
  return r;
}

/**
 * Move the department's HOD login to another person (PRD: the account belongs to the department).
 * The old login is switched off, its sessions end, and it is taken off the department (soft delete: the row and its name
 * stay for the audit trail) so the one-HOD-per-department rule is met. Pages, staff and files stay with the department.
 */
export async function moveHodAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await scope(fd);
  const p = parseForm(giveSchema, fd);
  if (!p.ok) return fail(p.error);
  const dept = await getDepartment(p.data.departmentId);
  if (!dept) return fail("That department was not found.");
  const old = await hodOf(dept.id);
  if (!old) return fail("This department has no head of department yet. Use Give access.");
  if (old.email === p.data.email) return fail("That is the current head of department. Enter the new person's email.");
  const existing = await findUserByEmail(p.data.email);
  if (existing) return fail(emailInUseMessage(existing));
  const db = await getDb();
  await db.update(schema.users).set({ status: "disabled", deletedAt: new Date() }).where(eq(schema.users.id, old.id));
  await destroyUserSessions(old.id);
  await audit({ actor, action: "hod.move_out", targetType: "user", targetId: old.id, departmentId: dept.id, details: { name: old.name, email: old.email }, ip });
  const { result } = await createInvitedUser({ actor, ip, name: p.data.name, email: p.data.email, role: "hod", departmentId: dept.id, prefix: "hod" });
  refresh();
  return { ...result, ok: `${old.name} no longer has access. ${result?.ok ?? ""}`.trim() };
}
