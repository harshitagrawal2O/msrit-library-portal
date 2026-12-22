"use server";

import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { actionContext, fail, parseForm } from "../action-utils";
import { getDepartment } from "../queries";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";

const fields = {
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9 ._-]{1,19}$/, "Enter the subject code, for example 21CS32."),
  name: z.string().trim().min(3, "Enter the subject name.").max(160, "The subject name is too long."),
  semester: z.coerce.number({ error: "Choose the semester." }).int().min(1, "Choose the semester (1 to 8).").max(8, "Choose the semester (1 to 8)."),
  scheme: z.string().trim().min(2, "Enter the scheme, for example 2021.").max(20, "The scheme is too long."),
};
const createSchema = z.object({ departmentId: z.uuid({ error: "Unknown department." }), ...fields });
const updateSchema = z.object({ id: z.uuid({ error: "Unknown subject." }), ...fields });
const idSchema = z.object({ id: z.uuid({ error: "Unknown subject." }) });

export async function createSubjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(createSchema, fd);
  if (!p.ok) return fail(p.error);
  ensure(can.manageSubjects(actor, p.data.departmentId));
  const dept = await getDepartment(p.data.departmentId);
  if (!dept) return fail("That department was not found.");
  const db = await getDb();
  const [same] = await db
    .select()
    .from(schema.subjects)
    .where(and(eq(schema.subjects.departmentId, dept.id), eq(schema.subjects.code, p.data.code), eq(schema.subjects.scheme, p.data.scheme)))
    .limit(1);
  if (same && !same.deletedAt) return fail(`${p.data.code} (scheme ${p.data.scheme}) is already in the list.`);
  let id: string;
  if (same) {
    // same code and scheme was deleted before: bring it back instead of making a duplicate
    await db.update(schema.subjects).set({ name: p.data.name, semester: p.data.semester, deletedAt: null }).where(eq(schema.subjects.id, same.id));
    id = same.id;
  } else {
    const [row] = await db.insert(schema.subjects).values({ departmentId: dept.id, code: p.data.code, name: p.data.name, semester: p.data.semester, scheme: p.data.scheme, createdBy: actor.id }).returning();
    id = row.id;
  }
  await audit({ actor, action: "subject.create", targetType: "subject", targetId: id, departmentId: dept.id, details: { code: p.data.code, name: p.data.name, semester: p.data.semester, scheme: p.data.scheme, restored: !!same }, ip });
  refresh();
  return { ok: `${p.data.code} ${p.data.name} was added.` };
}

async function loadSubject(id: string) {
  const db = await getDb();
  const [s] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, id)).limit(1);
  return s && !s.deletedAt ? s : null;
}

export async function updateSubjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(updateSchema, fd);
  if (!p.ok) return fail(p.error);
  const s = await loadSubject(p.data.id);
  if (!s) return fail("That subject was not found.");
  ensure(can.manageSubjects(actor, s.departmentId)); // scope comes from the stored subject, never from the form
  const db = await getDb();
  const [dup] = await db
    .select({ id: schema.subjects.id, deletedAt: schema.subjects.deletedAt })
    .from(schema.subjects)
    .where(and(eq(schema.subjects.departmentId, s.departmentId), eq(schema.subjects.code, p.data.code), eq(schema.subjects.scheme, p.data.scheme)))
    .limit(1);
  if (dup && dup.id !== s.id) return fail(`${p.data.code} (scheme ${p.data.scheme}) already exists${dup.deletedAt ? " as a deleted subject. Add it again from the add form to bring it back" : ""}.`);
  await db.update(schema.subjects).set({ code: p.data.code, name: p.data.name, semester: p.data.semester, scheme: p.data.scheme }).where(eq(schema.subjects.id, s.id));
  await audit({ actor, action: "subject.update", targetType: "subject", targetId: s.id, departmentId: s.departmentId, details: { from: { code: s.code, name: s.name, semester: s.semester, scheme: s.scheme }, to: p.data }, ip });
  refresh();
  return { ok: "Subject updated." };
}

export async function deleteSubjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(idSchema, fd);
  if (!p.ok) return fail(p.error);
  const s = await loadSubject(p.data.id);
  if (!s) return fail("That subject was not found.");
  ensure(can.manageSubjects(actor, s.departmentId));
  const db = await getDb();
  await db.update(schema.subjects).set({ deletedAt: new Date() }).where(eq(schema.subjects.id, s.id));
  await audit({ actor, action: "subject.delete", targetType: "subject", targetId: s.id, departmentId: s.departmentId, details: { code: s.code, name: s.name }, ip });
  refresh();
  return { ok: `${s.code} was removed from the list. Existing course packs and files are kept.` };
}
