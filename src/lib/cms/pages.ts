import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import { isLibrarian, type Actor } from "@/lib/permissions";
import { mediaIdsOf, snapshotSchema, type Section, type SectionType, isSectionType } from "./sections";

export type PageRow = typeof schema.pages.$inferSelect;

/** JSON with sorted keys, so the same content always gives the same text whatever order the database returns keys in. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
    .join(",")}}`;
}

/** Content fingerprint of a draft (title and sections). Used for conflict detection and the "unpublished changes" flag. */
export function contentHash(title: string, sections: { type: string; hidden: boolean; data: unknown }[]): string {
  return createHash("sha256")
    .update(stableStringify({ title, sections: sections.map((s) => ({ type: s.type, hidden: !!s.hidden, data: s.data })) }))
    .digest("hex")
    .slice(0, 24);
}

export async function readDraft(pageId: string, db?: Db): Promise<Section[]> {
  const d = db ?? (await getDb());
  const rows = await d
    .select()
    .from(schema.sections)
    .where(and(eq(schema.sections.pageId, pageId), isNull(schema.sections.deletedAt)))
    .orderBy(asc(schema.sections.order), asc(schema.sections.createdAt));
  return rows.filter((r) => isSectionType(r.type)).map((r) => ({ id: r.id, type: r.type as SectionType, hidden: r.hidden, data: r.data }));
}

/**
 * Replace the draft sections of a page with this list (upsert by id, soft-delete the rest).
 * Throws if a section id already belongs to another page.
 */
export async function replaceDraft(tx: Db, page: PageRow, title: string, sections: Section[], actorId: string): Promise<void> {
  const ids = sections.map((s) => s.id);
  if (ids.length) {
    const clash = await tx.select({ id: schema.sections.id, pageId: schema.sections.pageId }).from(schema.sections).where(inArray(schema.sections.id, ids));
    if (clash.some((c) => c.pageId !== page.id)) throw new Error("A section belongs to a different page.");
  }
  await tx
    .update(schema.sections)
    .set({ deletedAt: new Date() })
    .where(and(eq(schema.sections.pageId, page.id), isNull(schema.sections.deletedAt), ids.length ? notInArray(schema.sections.id, ids) : undefined));
  if (sections.length) {
    await tx
      .insert(schema.sections)
      .values(sections.map((s, i) => ({ id: s.id, pageId: page.id, type: s.type, order: i, data: s.data as never, hidden: s.hidden, createdBy: actorId })))
      .onConflictDoUpdate({
        target: schema.sections.id,
        set: {
          type: sql`excluded.type`,
          order: sql`excluded."order"`,
          data: sql`excluded.data`,
          hidden: sql`excluded.hidden`,
          deletedAt: null,
          updatedAt: new Date(),
        },
      });
  }
  await tx.update(schema.pages).set({ title, updatedAt: new Date() }).where(eq(schema.pages.id, page.id));
}

/** Does the draft differ from what is live? */
export function hasUnpublishedChanges(page: Pick<PageRow, "title" | "status">, draft: Section[], snapshot: unknown | null): boolean {
  if (!snapshot) return true;
  const snap = snapshotSchema.safeParse(snapshot);
  if (!snap.success) return true;
  return contentHash(page.title, draft) !== contentHash(snap.data.title, snap.data.sections.map((s) => ({ type: s.type, hidden: s.hidden, data: s.data })));
}

export type PageListEntry = {
  page: PageRow;
  deptCode: string | null;
  deptName: string | null;
  changed: boolean;
  version: { at: Date; by: string | null } | null;
};

/** Pages an actor may manage, for the page list. deleted=true gives the trash (last 30 days). */
export async function listPagesFor(actor: Actor, opts: { deleted?: boolean } = {}): Promise<PageListEntry[]> {
  const db = await getDb();
  const conds = [opts.deleted ? sql`${schema.pages.deletedAt} > now() - interval '30 days'` : isNull(schema.pages.deletedAt)];
  if (!isLibrarian(actor)) conds.push(actor.departmentIds.length ? inArray(schema.pages.departmentId, actor.departmentIds) : sql`false`);
  const rows = await db
    .select({ page: schema.pages, deptCode: schema.departments.code, deptName: schema.departments.name })
    .from(schema.pages)
    .leftJoin(schema.departments, eq(schema.departments.id, schema.pages.departmentId))
    .where(and(...conds))
    .orderBy(asc(schema.pages.menuOrder), asc(schema.pages.title));
  if (!rows.length) return [];
  const pageIds = rows.map((r) => r.page.id);
  const versionIds = rows.map((r) => r.page.publishedVersionId).filter((x): x is string => !!x);
  const versions = versionIds.length ? await db.select().from(schema.pageVersions).where(inArray(schema.pageVersions.id, versionIds)) : [];
  const vById = new Map(versions.map((v) => [v.id, v]));
  const drafts = opts.deleted
    ? []
    : await db
        .select()
        .from(schema.sections)
        .where(and(inArray(schema.sections.pageId, pageIds), isNull(schema.sections.deletedAt)))
        .orderBy(asc(schema.sections.order), asc(schema.sections.createdAt));
  const draftBy = new Map<string, Section[]>();
  for (const s of drafts) {
    if (!isSectionType(s.type)) continue;
    (draftBy.get(s.pageId) ?? draftBy.set(s.pageId, []).get(s.pageId)!).push({ id: s.id, type: s.type, hidden: s.hidden, data: s.data });
  }
  return rows.map((r) => {
    const v = r.page.publishedVersionId ? vById.get(r.page.publishedVersionId) : undefined;
    return {
      page: r.page,
      deptCode: r.deptCode,
      deptName: r.deptName,
      changed: r.page.status === "published" ? hasUnpublishedChanges(r.page, draftBy.get(r.page.id) ?? [], v?.snapshot ?? null) : false,
      version: v ? { at: v.publishedAt, by: v.publishedBy } : null,
    };
  });
}

/** Where is each media file used? Draft sections, live versions and the site logo. */
export async function mediaUsage(mediaIds: string[]): Promise<Map<string, { pageId: string; title: string; where: "draft" | "published" | "logo"; departmentId?: string | null }[]>> {
  const out = new Map<string, { pageId: string; title: string; where: "draft" | "published" | "logo"; departmentId?: string | null }[]>();
  if (!mediaIds.length) return out;
  const want = new Set(mediaIds);
  const db = await getDb();
  const add = (id: string, e: { pageId: string; title: string; where: "draft" | "published" | "logo"; departmentId?: string | null }) => {
    const list = out.get(id) ?? [];
    if (!list.some((x) => x.pageId === e.pageId && x.where === e.where)) list.push(e);
    out.set(id, list);
  };
  const secs = await db
    .select({ type: schema.sections.type, data: schema.sections.data, pageId: schema.pages.id, title: schema.pages.title, departmentId: schema.pages.departmentId })
    .from(schema.sections)
    .innerJoin(schema.pages, eq(schema.pages.id, schema.sections.pageId))
    .where(and(isNull(schema.sections.deletedAt), isNull(schema.pages.deletedAt)));
  for (const s of secs) for (const id of mediaIdsOf(s.type, s.data)) if (want.has(id)) add(id, { pageId: s.pageId, title: s.title, where: "draft", departmentId: s.departmentId });
  const live = await db
    .select({ snapshot: schema.pageVersions.snapshot, pageId: schema.pages.id, title: schema.pages.title, departmentId: schema.pages.departmentId })
    .from(schema.pages)
    .innerJoin(schema.pageVersions, eq(schema.pageVersions.id, schema.pages.publishedVersionId))
    .where(isNull(schema.pages.deletedAt));
  for (const v of live) {
    const snap = snapshotSchema.safeParse(v.snapshot);
    if (!snap.success) continue;
    for (const s of snap.data.sections) for (const id of mediaIdsOf(s.type, s.data)) if (want.has(id)) add(id, { pageId: v.pageId, title: v.title, where: "published", departmentId: v.departmentId });
  }
  const [logo] = await db.select().from(schema.settings).where(eq(schema.settings.key, "site.logoMediaId"));
  if (logo && typeof logo.value === "string" && want.has(logo.value)) add(logo.value, { pageId: "", title: "Site logo", where: "logo" });
  return out;
}

