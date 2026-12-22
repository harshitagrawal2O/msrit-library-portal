"use server";

import { z } from "zod";
import { and, eq, isNull, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { ensure } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { actionContext, emailField, fail, parseForm } from "../action-utils";
import { refresh } from "../refresh";
import type { ActionResult } from "../result";
import { getDepartment } from "../queries";
import { createStarterDepartmentPage } from "../starter-page";
import { createInvitedUser, emailInUseMessage, findUserByEmail } from "../users";

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const nameField = z.string().trim().min(3, "Enter the department name (at least 3 letters).").max(120, "The name is too long.");
const codeField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,10}$/, "The code is 2 to 10 letters or numbers, for example CSE.");

const createSchema = z.object({
  name: nameField,
  code: z.string().trim().toUpperCase().max(10).optional(),
  hodName: z.string().trim().max(120).optional(),
  hodEmail: z.string().trim().max(200).optional(),
});

const SKIP_WORDS = new Set(["and", "of", "in", "the", "for", "&"]);
/** "Civil Engineering" -> CE, "Computer Science and Engineering (AI and Data Science)" -> CSE. Brackets are ignored. */
function suggestCode(name: string): string {
  const words = name.replace(/\(.*?\)/g, " ").split(/[^A-Za-z0-9]+/).filter((w) => w && !SKIP_WORDS.has(w.toLowerCase()));
  const code = words.map((w) => w[0]).join("").toUpperCase().slice(0, 10);
  return code.length >= 2 ? code : (words[0] ?? "DEPT").toUpperCase().slice(0, 4);
}

/** Both the code and the web address (slug) must be unique among all departments, archived ones included. */
async function clash(code: string, slug: string, exceptId?: string): Promise<string | null> {
  const db = await getDb();
  const rows = await db
    .select({ code: schema.departments.code, slug: schema.departments.slug, name: schema.departments.name })
    .from(schema.departments)
    .where(and(isNull(schema.departments.deletedAt), exceptId ? ne(schema.departments.id, exceptId) : undefined));
  const c = rows.find((r) => r.code.toUpperCase() === code.toUpperCase());
  if (c) return `The code ${code} is already used by ${c.name}. Choose a different code.`;
  const s = rows.find((r) => r.slug === slug);
  if (s) return `The web address "${slug}" is already used by ${s.name}. Change the name slightly or use a different code.`;
  return null;
}

export async function createDepartmentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageDepartments(actor));
  const p = parseForm(createSchema, fd);
  if (!p.ok) return fail(p.error);
  const wantsHod = !!(p.data.hodName || p.data.hodEmail);
  if (wantsHod) ensure(can.manageHodAccess(actor));
  let hodEmail = "";
  if (wantsHod) {
    if (!p.data.hodName || p.data.hodName.length < 2) return fail("Enter the name of the head of department, or leave both HOD boxes empty.");
    const e = emailField.safeParse(p.data.hodEmail ?? "");
    if (!e.success) return fail("Enter a valid email address for the head of department, or leave both HOD boxes empty.");
    hodEmail = e.data;
    const existing = await findUserByEmail(hodEmail);
    if (existing) return fail(emailInUseMessage(existing));
  }
  const typedCode = p.data.code && /^[A-Z0-9]{2,10}$/.test(p.data.code) ? p.data.code : null;
  if (p.data.code && !typedCode) return fail("The code is 2 to 10 letters or numbers, for example CSE. Leave it empty to choose one automatically.");
  let code = typedCode ?? suggestCode(p.data.name);
  let slug = slugOf(code) || slugOf(p.data.name);
  let problem = await clash(code, slug);
  if (problem && !typedCode) {
    for (let i = 2; i < 20 && problem; i++) {
      code = `${suggestCode(p.data.name).slice(0, 8)}${i}`;
      slug = slugOf(code);
      problem = await clash(code, slug);
    }
  }
  if (problem) return fail(problem);
  const db = await getDb();
  const [dept] = await db.insert(schema.departments).values({ name: p.data.name, code, slug, createdBy: actor.id }).returning();
  await audit({ actor, action: "department.create", targetType: "department", targetId: dept.id, departmentId: dept.id, details: { name: dept.name, code: dept.code }, ip });
  await createStarterDepartmentPage(dept, actor.id);
  let tail = " A starter page is already live on the website. You can give its head of department access on the HOD access page.";
  let link: string | undefined;
  let linkLabel: string | undefined;
  if (wantsHod) {
    const { result: r } = await createInvitedUser({ actor, ip, name: p.data.hodName!, email: hodEmail, role: "hod", departmentId: dept.id, prefix: "hod" });
    tail = ` A starter page is live and the head of department login was created. ${r?.ok ?? ""}`;
    link = r?.link;
    linkLabel = r?.linkLabel;
  }
  refresh();
  return { ok: `Department "${dept.name}" (code ${dept.code}) was added.${tail}`, link, linkLabel };
}

const renameSchema = z.object({ id: z.uuid({ error: "Unknown department." }), name: nameField, code: codeField });

export async function renameDepartmentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageDepartments(actor));
  const p = parseForm(renameSchema, fd);
  if (!p.ok) return fail(p.error);
  const dept = await getDepartment(p.data.id);
  if (!dept) return fail("That department was not found.");
  // The slug is part of public links, so it stays when only the name changes; it follows the code only when the code changes.
  const slug = p.data.code === dept.code ? dept.slug : slugOf(p.data.code);
  const problem = await clash(p.data.code, slug, dept.id);
  if (problem) return fail(problem);
  if (dept.name === p.data.name && dept.code === p.data.code) return { ok: "Nothing was changed." };
  const db = await getDb();
  await db.update(schema.departments).set({ name: p.data.name, code: p.data.code, slug }).where(eq(schema.departments.id, dept.id));
  await audit({ actor, action: "department.rename", targetType: "department", targetId: dept.id, departmentId: dept.id, details: { from: { name: dept.name, code: dept.code, slug: dept.slug }, to: { name: p.data.name, code: p.data.code, slug } }, ip });
  refresh();
  return { ok: "Department updated." };
}

const statusSchema = z.object({ id: z.uuid({ error: "Unknown department." }), status: z.enum(["active", "archived"]) });

export async function setDepartmentStatusAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const { actor, ip } = await actionContext();
  ensure(can.manageDepartments(actor));
  const p = parseForm(statusSchema, fd);
  if (!p.ok) return fail(p.error);
  const dept = await getDepartment(p.data.id);
  if (!dept) return fail("That department was not found.");
  if (dept.status === p.data.status) return { ok: "Nothing was changed." };
  const db = await getDb();
  await db.update(schema.departments).set({ status: p.data.status }).where(eq(schema.departments.id, dept.id));
  await audit({ actor, action: p.data.status === "archived" ? "department.archive" : "department.unarchive", targetType: "department", targetId: dept.id, departmentId: dept.id, details: { name: dept.name }, ip });
  refresh();
  return {
    ok:
      p.data.status === "archived"
        ? `${dept.name} is archived. It no longer shows on the public website menu. Its files, staff and history are kept.`
        : `${dept.name} is active again.`,
  };
}
