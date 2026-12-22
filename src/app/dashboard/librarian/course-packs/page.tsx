import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, PageHeading } from "@/components/ui";
import { CreatePackForm } from "@/components/packs/pack-forms";
import { PackFilters, PackTable } from "@/components/packs/pack-views";
import { ensure, requireActor } from "@/lib/auth/guards";
import { shiftYear } from "@/lib/packs/constants";
import { parseListFilters } from "@/lib/packs/filters";
import { listPackRows, packYears } from "@/lib/packs/queries";
import { can } from "@/lib/permissions";

export const metadata = { title: "Course packs" };

export default async function LibrarianCoursePacks({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireActor();
  ensure(can.manageCoursePacks(actor));
  const f = await parseListFilters(await searchParams);
  const db = await getDb();
  const [rows, years, departments, subjects] = await Promise.all([
    listPackRows({ year: f.year, departmentId: f.departmentId, q: f.q }),
    packYears(),
    db.select({ id: schema.departments.id, code: schema.departments.code, name: schema.departments.name }).from(schema.departments).where(and(isNull(schema.departments.deletedAt), eq(schema.departments.status, "active"))).orderBy(asc(schema.departments.code)),
    db
      .select({ id: schema.subjects.id, code: schema.subjects.code, name: schema.subjects.name, semester: schema.subjects.semester, dept: schema.departments.code })
      .from(schema.subjects)
      .innerJoin(schema.departments, eq(schema.departments.id, schema.subjects.departmentId))
      .where(isNull(schema.subjects.deletedAt))
      .orderBy(asc(schema.departments.code), asc(schema.subjects.semester), asc(schema.subjects.name)),
  ]);
  const yearChoices = [...new Set([...years, shiftYear(f.current, -1), f.current, shiftYear(f.current, 1)])].sort().reverse();

  return (
    <>
      <PageHeading title="Course packs" lead="One pack per subject per academic year, holding notes, slides, question papers and more.">
        <a href="#new-pack" className="font-ui inline-flex min-h-10 items-center justify-center rounded-[4px] border border-rose bg-rose px-4 py-2 text-sm font-semibold text-on-rose">
          New course pack
        </a>
      </PageHeading>
      <PackFilters years={yearChoices} departments={departments} values={{ year: f.yearValue, departmentId: f.departmentId, q: f.q }} />
      <PackTable rows={rows} href={(id) => `/dashboard/librarian/course-packs/${id}`} />
      <Card id="new-pack" className="mt-8 scroll-mt-4">
        <h2 className="font-display mb-1 text-xl font-bold text-ink">Create a course pack</h2>
        <p className="mb-4 text-muted">Pick the subject and year. You can add files straight away. Staff teaching the subject can also add their own material.</p>
        {subjects.length === 0 ? (
          <p className="text-muted">There are no subjects yet. The head of department adds subjects to the department first.</p>
        ) : (
          <CreatePackForm
            subjects={subjects.map((s) => ({ id: s.id, label: `${s.dept} - Sem ${s.semester} - ${s.code} ${s.name}` }))}
            years={yearChoices}
            defaultYear={f.current}
          />
        )}
      </Card>
    </>
  );
}
