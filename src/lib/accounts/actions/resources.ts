"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { actionContext, fail, parseForm } from "../action-utils";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";

async function load(id: string) {
  const db = await getDb();
  const [r] = await db.select().from(schema.resources).where(eq(schema.resources.id, id)).limit(1);
  return r && !r.deletedAt ? r : null;
}

const updateSchema = z.object({
  id: z.uuid({ error: "Unknown file." }),
  title: z.string().trim().min(2, "Give the file a title.").max(160, "The title is too long (160 letters at most)."),
  type: z.enum(["syllabus", "question_paper", "lab_manual", "other"], { error: "Choose what kind of file this is." }),
  semester: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(1).max(8).nullable()),
  visibility: z.enum(["everyone", "campus", "staff"], { error: "Choose who can see the file." }),
});

export async function updateResourceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(updateSchema, fd);
  if (!p.ok) return fail(p.error);
  const r = await load(p.data.id);
  if (!r) return fail("That file was not found.");
  ensure(can.manageResources(actor, r.departmentId));
  const db = await getDb();
  await db.update(schema.resources).set({ title: p.data.title, type: p.data.type, semester: p.data.semester, visibility: p.data.visibility }).where(eq(schema.resources.id, r.id));
  await audit({
    actor,
    action: "resource.update",
    targetType: "resource",
    targetId: r.id,
    departmentId: r.departmentId,
    details: { from: { title: r.title, type: r.type, semester: r.semester, visibility: r.visibility }, to: p.data },
    ip,
  });
  refresh();
  return { ok: "Saved." };
}

const idSchema = z.object({ id: z.uuid({ error: "Unknown file." }) });

/** Soft delete: the file stays on disk and in the database, it just stops being listed or served. */
export async function deleteResourceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  const p = parseForm(idSchema, fd);
  if (!p.ok) return fail(p.error);
  const r = await load(p.data.id);
  if (!r) return fail("That file was not found.");
  ensure(can.manageResources(actor, r.departmentId));
  const db = await getDb();
  await db.update(schema.resources).set({ deletedAt: new Date() }).where(eq(schema.resources.id, r.id));
  await audit({ actor, action: "resource.delete", targetType: "resource", targetId: r.id, departmentId: r.departmentId, details: { title: r.title }, ip });
  refresh();
  return { ok: `"${r.title}" was removed from the list. The file itself is kept on the server.` };
}
