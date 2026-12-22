import { notFound } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PageBody } from "@/components/public/sections";
import { Alert } from "@/components/ui";
import { ensure, requireRole } from "@/lib/auth/guards";
import { buildRenderCtx, visibleSections } from "@/lib/cms/data";
import { readDraft } from "@/lib/cms/pages";
import { parseSection, type Section } from "@/lib/cms/sections";
import { can } from "@/lib/permissions";

export const metadata = { title: "Preview", robots: { index: false, follow: false } };

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Signed-in preview of a page: the draft, or one saved version with ?version=. Never reachable by visitors. */
export default async function PreviewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ version?: string }> }) {
  const { id } = await params;
  const { version } = await searchParams;
  const actor = await requireRole(["librarian", "super_admin", "hod"], { next: `/preview/${id}` });
  if (!GUID.test(id)) notFound();
  const db = await getDb();
  const [row] = await db
    .select({ page: schema.pages, deptName: schema.departments.name })
    .from(schema.pages)
    .leftJoin(schema.departments, eq(schema.departments.id, schema.pages.departmentId))
    .where(and(eq(schema.pages.id, id), isNull(schema.pages.deletedAt)))
    .limit(1);
  if (!row) notFound();
  ensure(can.editPage(actor, row.page.departmentId));

  let title = row.page.title;
  let sections: Section[];
  let label = "Draft preview. Visitors do not see this until you publish.";
  if (version) {
    if (!GUID.test(version)) notFound();
    const [v] = await db.select().from(schema.pageVersions).where(and(eq(schema.pageVersions.id, version), eq(schema.pageVersions.pageId, id)));
    if (!v) notFound();
    const snap = visibleSections(v.snapshot);
    title = snap.title || title;
    sections = snap.sections;
    label = "You are looking at a saved version from the history.";
  } else {
    sections = (await readDraft(id, db)).map((s) => {
      const r = parseSection(s);
      return r.ok ? { id: s.id, type: r.section.type, hidden: r.section.hidden, data: r.section.data } : s;
    });
    sections = sections.filter((s) => parseSection(s).ok);
  }
  const ctx = await buildRenderCtx(sections, { forceNews: row.page.slug === "home" });
  return (
    <>
      <div className="px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-[76rem]">
          <Alert tone="warn">{label}</Alert>
        </div>
      </div>
      <PageBody
        title={title}
        crumbs={row.deptName ? [{ label: "Departments" }, { label: row.deptName }] : undefined}
        sections={sections}
        ctx={ctx}
        autoNews={row.page.slug === "home" && !row.page.departmentId}
      />
    </>
  );
}
