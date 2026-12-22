"use server";

import { and, desc, eq, isNull, max, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, schema, type Db } from "@/db";
import { audit } from "@/lib/audit";
import { ensure, requireActor } from "@/lib/auth/guards";
import { can, isLibrarian, type Actor } from "@/lib/permissions";
import { requestMeta } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";
import {
  contentHash,
  mediaUsage,
  readDraft,
  replaceDraft,
  type PageRow,
} from "./pages";
import { parseSection, RESERVED_SLUGS, SLUG_RE, slugify, snapshotSchema, type Section, SECTION_TYPES } from "./sections";

/* Every action starts by loading the signed-in actor and re-checking can.* on the server. Hiding a button is never the check. */

const guid = z.guid();
const UUID_ERR = "That item could not be found.";

async function actorAndPage(pageId: unknown, opts: { deleted?: boolean } = {}) {
  const actor = await requireActor();
  if (!guid.safeParse(pageId).success) notFound();
  const db = await getDb();
  const [page] = await db
    .select()
    .from(schema.pages)
    .where(and(eq(schema.pages.id, pageId as string), opts.deleted ? sql`true` : isNull(schema.pages.deletedAt)))
    .limit(1);
  if (!page) notFound();
  ensure(can.editPage(actor, page.departmentId));
  return { actor, page, db };
}

const isHodLocked = (actor: Actor, page: PageRow) => actor.role === "hod" && page.pendingApproval;
const ctxAudit = async () => (await requestMeta()).ip;

function touch(page: PageRow) {
  revalidatePath("/dashboard/pages");
  revalidatePath(`/dashboard/pages/${page.id}`);
}

// ── create ───────────────────────────────────────────────────────

export type CreatePageState = { error?: string } | undefined;

const createSchema = z.object({
  title: z.string().trim().min(1, "Give the page a title.").max(120, "The title is too long (120 characters at most)."),
  slug: z.string().trim().max(60).optional(),
  departmentId: z.string().optional(),
});

export async function createPageAction(_prev: CreatePageState, form: FormData): Promise<CreatePageState> {
  const actor = await requireActor();
  ensure(actor.role === "librarian" || actor.role === "super_admin" || actor.role === "hod");
  const parsed = createSchema.safeParse({
    title: form.get("title"),
    slug: form.get("slug") || undefined,
    departmentId: form.get("departmentId") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const db = await getDb();

  // HODs always create in their own department, whatever the form says.
  let departmentId: string | null = null;
  if (actor.role === "hod") departmentId = actor.departmentIds[0] ?? null;
  else if (parsed.data.departmentId) departmentId = parsed.data.departmentId;
  if (actor.role === "hod" && !departmentId) return { error: "Your account is not linked to a department. Ask the librarian." };
  if (departmentId) {
    if (!guid.safeParse(departmentId).success) return { error: UUID_ERR };
    const [d] = await db.select().from(schema.departments).where(and(eq(schema.departments.id, departmentId), isNull(schema.departments.deletedAt)));
    if (!d || d.status !== "active") return { error: "That department is not available." };
  }
  ensure(can.editPage(actor, departmentId));

  const slug = slugify(parsed.data.slug || parsed.data.title);
  if (!slug || !SLUG_RE.test(slug)) return { error: "The web address needs letters or numbers. Try a different title." };
  if (!departmentId && RESERVED_SLUGS.includes(slug)) return { error: `"${slug}" is used by the system. Choose another web address.` };
  const [dup] = await db
    .select({ id: schema.pages.id, deletedAt: schema.pages.deletedAt })
    .from(schema.pages)
    .where(and(eq(schema.pages.slug, slug), departmentId ? eq(schema.pages.departmentId, departmentId) : isNull(schema.pages.departmentId)));
  if (dup) return { error: dup.deletedAt ? `A deleted page already uses the address "${slug}". Restore it from the trash, or use another address.` : `A page already uses the address "${slug}". Choose another.` };

  const [{ m }] = await db
    .select({ m: max(schema.pages.menuOrder) })
    .from(schema.pages)
    .where(departmentId ? eq(schema.pages.departmentId, departmentId) : isNull(schema.pages.departmentId));
  const [page] = await db
    .insert(schema.pages)
    .values({ title: parsed.data.title, slug, departmentId, menuOrder: (m ?? 0) + 10, createdBy: actor.id, showInMenu: slug !== "home" })
    .returning();
  await db.insert(schema.sections).values({
    pageId: page.id,
    type: "text",
    order: 0,
    createdBy: actor.id,
    data: { heading: "", body: "Write your text here.", align: "left", panel: false },
  });
  await audit({ actor, action: "page.create", targetType: "page", targetId: page.id, departmentId, details: { title: page.title, slug }, ip: await ctxAudit() });
  revalidatePath("/dashboard/pages");
  redirect(`/dashboard/pages/${page.id}`);
}

// ── save draft (autosave) ────────────────────────────────────────

const draftInput = z.object({
  pageId: z.string(),
  baseHash: z.string().max(64),
  title: z.string().trim().min(1, "The page needs a title.").max(120),
  sections: z
    .array(z.object({ id: guid, type: z.enum(SECTION_TYPES), hidden: z.boolean(), data: z.unknown() }))
    .max(60, "A page can have 60 sections at most."),
});

export type SaveDraftResult =
  | { ok: true; hash: string; savedAt: string }
  | { ok: false; error: string; conflict?: boolean; sectionErrors?: Record<string, string> };

export async function saveDraftAction(input: z.input<typeof draftInput>): Promise<SaveDraftResult> {
  const parsedIn = draftInput.safeParse(input);
  if (!parsedIn.success) return { ok: false, error: parsedIn.error.issues[0].message };
  const { actor, page, db } = await actorAndPage(parsedIn.data.pageId);
  if (isHodLocked(actor, page)) return { ok: false, error: "This page is waiting for the librarian's approval and cannot be edited. Withdraw the request first." };

  const sectionErrors: Record<string, string> = {};
  const clean: Section[] = [];
  for (const s of parsedIn.data.sections) {
    const r = parseSection(s);
    if (!r.ok) sectionErrors[s.id] = r.error;
    else clean.push({ id: s.id, type: r.section.type, hidden: r.section.hidden, data: r.section.data });
  }
  if (Object.keys(sectionErrors).length) {
    const n = parsedIn.data.sections.findIndex((s) => sectionErrors[s.id]) + 1;
    return { ok: false, error: `Section ${n} cannot be saved yet: ${Object.values(sectionErrors)[0]}`, sectionErrors };
  }

  const current = await readDraft(page.id, db);
  if (contentHash("", current) !== parsedIn.data.baseHash) {
    return { ok: false, conflict: true, error: "Someone else saved changes to this page. Reload the page to see them, then make your change again." };
  }
  try {
    await db.transaction(async (tx) => {
      await replaceDraft(tx as unknown as Db, page, parsedIn.data.title, clean, actor.id);
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The draft could not be saved." };
  }
  await audit({ actor, action: "page.update", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { sections: clean.length }, ip: await ctxAudit() });
  return { ok: true, hash: contentHash("", clean), savedAt: new Date().toISOString() };
}

// ── publish, request, approve, reject, unpublish, rollback ───────

export type PublishResult = { ok: true; requested?: boolean; versionId?: string } | { ok: false; error: string };

async function publishNow(db: Db, actor: Pick<Actor, "id" | "name">, page: PageRow, note: string | null): Promise<PublishResult> {
  const draft = await readDraft(page.id, db);
  const clean: Section[] = [];
  for (const [i, s] of draft.entries()) {
    const r = parseSection(s);
    if (!r.ok) return { ok: false, error: `Section ${i + 1} is not valid: ${r.error}` };
    clean.push({ id: s.id, type: r.section.type, hidden: r.section.hidden, data: r.section.data });
  }
  const snapshot = { title: page.title, sections: clean };
  const versionId = await db.transaction(async (tx) => {
    const [v] = await tx
      .insert(schema.pageVersions)
      .values({ pageId: page.id, snapshot, publishedBy: actor.id, note, createdBy: actor.id })
      .returning({ id: schema.pageVersions.id });
    await tx
      .update(schema.pages)
      .set({ status: "published", publishedVersionId: v.id, pendingApproval: false, updatedAt: new Date() })
      .where(eq(schema.pages.id, page.id));
    return v.id;
  });
  await audit({ actor, action: "page.publish", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { versionId, note }, ip: await ctxAudit() });
  touch(page);
  revalidatePath("/", "layout");
  return { ok: true, versionId };
}

/** HOD-6: when the setting is on, a HOD publishing a department page sends a request instead of going live. */
async function publishOrRequest(db: Db, actor: Actor, page: PageRow, note: string | null): Promise<PublishResult> {
  const needsApproval = actor.role === "hod" && page.departmentId !== null && (await getSetting("approval.hodPages"));
  if (!needsApproval) return publishNow(db, actor, page, note);
  // check the draft is valid before asking the librarian to review it
  const draft = await readDraft(page.id, db);
  for (const [i, s] of draft.entries()) {
    const r = parseSection(s);
    if (!r.ok) return { ok: false, error: `Section ${i + 1} is not valid: ${r.error}` };
  }
  await db.update(schema.pages).set({ pendingApproval: true, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.publish_request", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { note }, ip: await ctxAudit() });
  touch(page);
  return { ok: true, requested: true };
}

const noteSchema = z.string().trim().max(300).optional();

export async function publishPageAction(input: { pageId: string; note?: string }): Promise<PublishResult> {
  const { actor, page, db } = await actorAndPage(input.pageId);
  if (isHodLocked(actor, page)) return { ok: false, error: "A publish request for this page is already waiting for the librarian." };
  const note = noteSchema.safeParse(input.note);
  if (!note.success) return { ok: false, error: "The note is too long (300 characters at most)." };
  return publishOrRequest(db, actor, page, note.data || null);
}

export async function unpublishPageAction(pageId: string): Promise<PublishResult> {
  const { actor, page, db } = await actorAndPage(pageId);
  if (isHodLocked(actor, page)) return { ok: false, error: "This page is waiting for approval. Withdraw the request first." };
  if (page.slug === "home" && page.departmentId === null) return { ok: false, error: "The home page cannot be taken offline. Publish a new version instead." };
  await db.update(schema.pages).set({ status: "draft", publishedVersionId: null, pendingApproval: false, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.unpublish", targetType: "page", targetId: page.id, departmentId: page.departmentId, ip: await ctxAudit() });
  touch(page);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function rollbackAction(input: { pageId: string; versionId: string }): Promise<PublishResult> {
  const { actor, page, db } = await actorAndPage(input.pageId);
  if (isHodLocked(actor, page)) return { ok: false, error: "This page is waiting for approval. Withdraw the request first." };
  if (!guid.safeParse(input.versionId).success) return { ok: false, error: UUID_ERR };
  const [v] = await db.select().from(schema.pageVersions).where(and(eq(schema.pageVersions.id, input.versionId), eq(schema.pageVersions.pageId, page.id)));
  if (!v) return { ok: false, error: UUID_ERR };
  const snap = snapshotSchema.safeParse(v.snapshot);
  if (!snap.success) return { ok: false, error: "That version is damaged and cannot be restored." };
  const sections: Section[] = [];
  for (const s of snap.data.sections) {
    const r = parseSection(s);
    if (r.ok) sections.push({ id: s.id, type: r.section.type, hidden: r.section.hidden, data: r.section.data });
  }
  await db.transaction(async (tx) => {
    await replaceDraft(tx as unknown as Db, page, snap.data.title, sections, actor.id);
  });
  await audit({ actor, action: "page.rollback", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { fromVersionId: v.id, publishedAt: v.publishedAt }, ip: await ctxAudit() });
  const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(v.publishedAt);
  const [fresh] = await db.select().from(schema.pages).where(eq(schema.pages.id, page.id));
  // a rollback is a new version (never a rewrite of history)
  return publishOrRequest(db, actor, fresh, `Rolled back to the version of ${when}`);
}

export async function approvePageAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  ensure(can.editSite(actor));
  if (!page.pendingApproval) redirect("/dashboard/pages?notice=" + encodeURIComponent("That request is no longer waiting."));
  const [req] = await db
    .select()
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.targetId, page.id), eq(schema.auditLog.action, "page.publish_request")))
    .orderBy(desc(schema.auditLog.at))
    .limit(1);
  const requestNote = (req?.details as { note?: string } | undefined)?.note;
  const res = await publishNow(db, actor, page, requestNote ? `Approved. ${requestNote}` : "Approved by the librarian");
  if (!res.ok) redirect("/dashboard/pages?tone=error&notice=" + encodeURIComponent(res.error));
  await audit({ actor, action: "page.approve", targetType: "page", targetId: page.id, departmentId: page.departmentId, ip: await ctxAudit() });
  redirect("/dashboard/pages?notice=" + encodeURIComponent(`"${page.title}" was approved and is now live.`));
}

export async function rejectPageAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  ensure(can.editSite(actor));
  const reason = String(form.get("reason") ?? "").trim().slice(0, 300);
  await db.update(schema.pages).set({ pendingApproval: false, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.reject", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { reason }, ip: await ctxAudit() });
  touch(page);
  redirect("/dashboard/pages?notice=" + encodeURIComponent(`The request for "${page.title}" was sent back to the department.`));
}

export async function withdrawRequestAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  await db.update(schema.pages).set({ pendingApproval: false, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.withdraw_request", targetType: "page", targetId: page.id, departmentId: page.departmentId, ip: await ctxAudit() });
  touch(page);
  redirect(`/dashboard/pages/${page.id}`);
}

// ── settings, list actions ───────────────────────────────────────

const settingsSchema = z.object({
  pageId: z.string(),
  slug: z.string().trim().min(1).max(60),
  showInMenu: z.boolean(),
  visibility: z.enum(["public", "hidden"]),
});
export type SettingsResult = { ok: true; slug: string } | { ok: false; error: string };

export async function updatePageSettingsAction(input: z.input<typeof settingsSchema>): Promise<SettingsResult> {
  const p = settingsSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const { actor, page, db } = await actorAndPage(p.data.pageId);
  if (isHodLocked(actor, page)) return { ok: false, error: "This page is waiting for approval and cannot be changed." };
  const slug = slugify(p.data.slug);
  if (!slug || !SLUG_RE.test(slug)) return { ok: false, error: "The web address needs letters or numbers." };
  const isHome = page.slug === "home";
  if (isHome && slug !== "home") return { ok: false, error: "The web address of a home page cannot change." };
  if (isHome && p.data.visibility === "hidden") return { ok: false, error: "A home page cannot be hidden. Edit it instead." };
  if (page.departmentId === null && RESERVED_SLUGS.includes(slug)) return { ok: false, error: `"${slug}" is used by the system. Choose another web address.` };
  if (slug !== page.slug) {
    const [dup] = await db
      .select({ id: schema.pages.id })
      .from(schema.pages)
      .where(and(eq(schema.pages.slug, slug), page.departmentId ? eq(schema.pages.departmentId, page.departmentId) : isNull(schema.pages.departmentId)));
    if (dup) return { ok: false, error: `A page (or a deleted page) already uses the address "${slug}".` };
  }
  await db
    .update(schema.pages)
    .set({ slug, showInMenu: p.data.showInMenu, visibility: p.data.visibility, updatedAt: new Date() })
    .where(eq(schema.pages.id, page.id));
  await audit({
    actor,
    action: "page.update",
    targetType: "page",
    targetId: page.id,
    departmentId: page.departmentId,
    details: { slug, showInMenu: p.data.showInMenu, visibility: p.data.visibility },
    ip: await ctxAudit(),
  });
  touch(page);
  revalidatePath("/", "layout");
  return { ok: true, slug };
}

function back(notice: string, tone?: "error"): never {
  redirect(`/dashboard/pages?notice=${encodeURIComponent(notice)}${tone ? "&tone=error" : ""}`);
}

export async function renamePageAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  if (isHodLocked(actor, page)) back("That page is waiting for approval and cannot be renamed.", "error");
  const title = z.string().trim().min(1).max(120).safeParse(form.get("title"));
  if (!title.success) back("Give the page a title (120 characters at most).", "error");
  await db.update(schema.pages).set({ title: title.data, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.update", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { rename: title.data }, ip: await ctxAudit() });
  back(`Renamed to "${title.data}". The new name goes live the next time you publish the page.`);
}

export async function togglePageFlagAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  const flag = form.get("flag");
  if (isHodLocked(actor, page)) back("That page is waiting for approval.", "error");
  if (flag === "hide") {
    if (page.slug === "home") back("A home page cannot be hidden.", "error");
    const visibility = page.visibility === "public" ? "hidden" : "public";
    await db.update(schema.pages).set({ visibility, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
    await audit({ actor, action: "page.update", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { visibility }, ip: await ctxAudit() });
    back(visibility === "hidden" ? `"${page.title}" is hidden. Visitors see a "page not found" message.` : `"${page.title}" is visible again.`);
  } else if (flag === "menu") {
    const showInMenu = !page.showInMenu;
    await db.update(schema.pages).set({ showInMenu, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
    await audit({ actor, action: "page.update", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { showInMenu }, ip: await ctxAudit() });
    back(showInMenu ? `"${page.title}" now shows in the menu.` : `"${page.title}" is removed from the menu.`);
  }
  back("Nothing changed.", "error");
}

export async function moveMenuAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  const dir = form.get("dir") === "up" ? -1 : 1;
  const siblings = await db
    .select()
    .from(schema.pages)
    .where(and(isNull(schema.pages.deletedAt), page.departmentId ? eq(schema.pages.departmentId, page.departmentId) : isNull(schema.pages.departmentId)))
    .orderBy(schema.pages.menuOrder, schema.pages.title);
  const i = siblings.findIndex((s) => s.id === page.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= siblings.length) back("That page is already at the end of the list.");
  const order = siblings.map((s) => s.id);
  [order[i], order[j]] = [order[j], order[i]];
  await db.transaction(async (tx) => {
    for (const [idx, id] of order.entries()) {
      await tx.update(schema.pages).set({ menuOrder: (idx + 1) * 10 }).where(eq(schema.pages.id, id));
    }
  });
  await audit({ actor, action: "page.update", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { menuMove: dir < 0 ? "up" : "down" }, ip: await ctxAudit() });
  revalidatePath("/", "layout");
  back(`Moved "${page.title}" ${dir < 0 ? "up" : "down"}.`);
}

export async function deletePageAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"));
  if (isHodLocked(actor, page)) back("That page is waiting for approval.", "error");
  if (page.slug === "home" && page.departmentId === null) back("The site home page cannot be deleted. Edit it instead.", "error");
  await db.update(schema.pages).set({ deletedAt: new Date(), pendingApproval: false, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.delete", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { title: page.title, slug: page.slug }, ip: await ctxAudit() });
  revalidatePath("/", "layout");
  back(`"${page.title}" was moved to the trash. You can restore it for 30 days.`);
}

export async function restorePageAction(form: FormData): Promise<void> {
  const { actor, page, db } = await actorAndPage(form.get("pageId"), { deleted: true });
  if (!page.deletedAt) back("That page is not in the trash.", "error");
  if (Date.now() - page.deletedAt.getTime() > 30 * 24 * 3600 * 1000) back("That page was deleted more than 30 days ago and can no longer be restored.", "error");
  await db.update(schema.pages).set({ deletedAt: null, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
  await audit({ actor, action: "page.restore", targetType: "page", targetId: page.id, departmentId: page.departmentId, details: { title: page.title }, ip: await ctxAudit() });
  revalidatePath("/", "layout");
  back(`"${page.title}" was restored.`);
}

// ── media ────────────────────────────────────────────────────────

async function actorAndMedia(mediaId: unknown) {
  const actor = await requireActor();
  ensure(isLibrarian(actor) || actor.role === "hod");
  if (!guid.safeParse(mediaId).success) notFound();
  const db = await getDb();
  const [m] = await db
    .select()
    .from(schema.mediaFiles)
    .where(and(eq(schema.mediaFiles.id, mediaId as string), eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)))
    .limit(1);
  if (!m) notFound();
  // a HOD may only change media of their own department; site-wide media belongs to the librarian
  ensure(isLibrarian(actor) || (m.departmentId !== null && actor.departmentIds.includes(m.departmentId)));
  return { actor, m, db };
}

export async function updateMediaAction(form: FormData): Promise<void> {
  const { actor, m, db } = await actorAndMedia(form.get("mediaId"));
  const alt = z.string().trim().max(300).safeParse(form.get("alt") ?? "");
  const name = z.string().trim().min(1).max(200).safeParse(form.get("name") ?? m.originalName);
  if (!alt.success || !name.success) redirect("/dashboard/media?tone=error&notice=" + encodeURIComponent("The name or description is too long."));
  await db.update(schema.mediaFiles).set({ alt: alt.data, originalName: name.data, updatedAt: new Date() }).where(eq(schema.mediaFiles.id, m.id));
  await audit({ actor, action: "media.update", targetType: "media", targetId: m.id, departmentId: m.departmentId, details: { alt: alt.data, name: name.data }, ip: await ctxAudit() });
  revalidatePath("/dashboard/media");
  redirect("/dashboard/media?notice=" + encodeURIComponent("Saved."));
}

export async function deleteMediaAction(form: FormData): Promise<void> {
  const { actor, m, db } = await actorAndMedia(form.get("mediaId"));
  const used = (await mediaUsage([m.id])).get(m.id) ?? [];
  if (used.length) {
    const where = [...new Set(used.map((u) => u.title))].slice(0, 4).join(", ");
    redirect("/dashboard/media?tone=error&notice=" + encodeURIComponent(`This file is used on: ${where}. Remove it from those pages first, then delete it.`));
  }
  await db.update(schema.mediaFiles).set({ deletedAt: new Date() }).where(eq(schema.mediaFiles.id, m.id));
  await audit({ actor, action: "media.delete", targetType: "media", targetId: m.id, departmentId: m.departmentId, details: { name: m.originalName }, ip: await ctxAudit() });
  revalidatePath("/dashboard/media");
  redirect("/dashboard/media?notice=" + encodeURIComponent(`"${m.originalName}" was deleted. The file is kept on disk for 30 days.`));
}
