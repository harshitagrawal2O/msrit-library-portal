import "server-only";
import { randomUUID } from "node:crypto";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";
import { sectionSchemas, type SectionType } from "@/lib/cms/sections";

type Spec = { type: SectionType; data: Record<string, unknown> };

/** A ready, published home page for a new department, so its public page exists the moment the department is added and the HOD has something to click and edit. */
export async function createStarterDepartmentPage(dept: { id: string; name: string }, by: string) {
  const specs: Spec[] = [
    { type: "banner", data: { title: `Department of ${dept.name}`, text: "Library resources for students and faculty of the department.", tone: "plum" } },
    {
      type: "text",
      data: {
        heading: "Welcome",
        body: `This is the library page of the Department of ${dept.name}. The head of the department keeps the syllabus, question papers and notices here.\n\nCourse packs for the subjects of the department are shared by the teachers who handle them. Ask your teacher if a subject you need is missing.`,
      },
    },
    {
      type: "links",
      data: {
        heading: "Quick links",
        columns: "2",
        links: [
          { label: "Course packs", href: "/course-packs", note: "Study material by subject and semester" },
          { label: "All departments", href: "/departments" },
        ],
      },
    },
    { type: "contact", data: { heading: "Reach the library", useSite: true } },
  ];
  const sections = specs.map((s) => ({ id: randomUUID(), type: s.type, hidden: false, data: sectionSchemas[s.type].parse(s.data) }));
  const title = `Department of ${dept.name}`;
  const db = await getDb();
  const [page] = await db.insert(schema.pages).values({ title, slug: "home", departmentId: dept.id, menuOrder: 0, showInMenu: false, createdBy: by }).returning();
  await db.insert(schema.sections).values(sections.map((s, i) => ({ id: s.id, pageId: page.id, type: s.type, order: i, data: s.data as never, hidden: false, createdBy: by })));
  const [v] = await db
    .insert(schema.pageVersions)
    .values({ pageId: page.id, snapshot: { title, sections }, publishedBy: by, note: "Starter page", createdBy: by })
    .returning();
  await db.update(schema.pages).set({ status: "published", publishedVersionId: v.id }).where(eq(schema.pages.id, page.id));
  return page.id;
}
