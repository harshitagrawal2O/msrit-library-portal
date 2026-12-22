import { notFound } from "next/navigation";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PageEditor, type EditorVersion } from "@/components/cms/page-editor";
import { ensure, requireRole } from "@/lib/auth/guards";
import { buildRenderCtx } from "@/lib/cms/data";
import { contentHash, hasUnpublishedChanges, readDraft } from "@/lib/cms/pages";
import { parseSection, type Section } from "@/lib/cms/sections";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";

export const metadata = { title: "Edit page" };

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireRole(["librarian", "super_admin", "hod"], { next: `/dashboard/pages/${id}` });
  if (!GUID.test(id)) notFound();
  const db = await getDb();
  const [row] = await db
    .select({ page: schema.pages, deptName: schema.departments.name, deptCode: schema.departments.code })
    .from(schema.pages)
    .leftJoin(schema.departments, eq(schema.departments.id, schema.pages.departmentId))
    .where(and(eq(schema.pages.id, id), isNull(schema.pages.deletedAt)))
    .limit(1);
  if (!row) notFound();
  const page = row.page;
  ensure(can.editPage(actor, page.departmentId)); // a HOD opening another department's page (or a site page) gets the 403 page

  const draftRaw = await readDraft(page.id, db);
  const draft: Section[] = draftRaw.map((s) => {
    const r = parseSection(s);
    return r.ok ? { id: s.id, type: r.section.type, hidden: r.section.hidden, data: r.section.data } : s;
  });

  const versions = await db.select().from(schema.pageVersions).where(eq(schema.pageVersions.pageId, page.id)).orderBy(desc(schema.pageVersions.publishedAt)).limit(30);
  const byIds = [...new Set(versions.map((v) => v.publishedBy).filter((x): x is string => !!x))];
  const users = byIds.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, byIds)) : [];
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const live = versions.find((v) => v.id === page.publishedVersionId);
  const editorVersions: EditorVersion[] = versions.map((v) => ({
    id: v.id,
    publishedAt: v.publishedAt.toISOString(),
    by: (v.publishedBy && nameOf.get(v.publishedBy)) || "Unknown",
    note: v.note,
    current: v.id === page.publishedVersionId,
  }));

  const [decision] = await db
    .select()
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.targetId, page.id), inArray(schema.auditLog.action, ["page.reject", "page.publish_request"])))
    .orderBy(desc(schema.auditLog.at))
    .limit(1);

  const role = actor.role === "hod" ? "hod" : "librarian";
  const ctx = await buildRenderCtx(draft, { forceNews: true });

  return (
    <PageEditor
      key={page.id}
      page={{
        id: page.id,
        title: page.title,
        slug: page.slug,
        status: page.status,
        visibility: page.visibility,
        showInMenu: page.showInMenu,
        pendingApproval: page.pendingApproval,
        departmentName: row.deptName,
        departmentCode: row.deptCode,
        isSiteHome: page.slug === "home" && !page.departmentId,
      }}
      initialSections={draft}
      initialHash={contentHash("", draftRaw)}
      versions={editorVersions}
      ctx={ctx}
      role={role}
      approvalOn={await getSetting("approval.hodPages")}
      locked={actor.role === "hod" && page.pendingApproval}
      hasUnpublished={page.status === "published" && hasUnpublishedChanges(page, draftRaw, live?.snapshot ?? null)}
      lastDecision={decision?.action === "page.reject" ? { kind: "rejected", reason: (decision.details as { reason?: string })?.reason || null, at: decision.at.toISOString() } : null}
    />
  );
}
