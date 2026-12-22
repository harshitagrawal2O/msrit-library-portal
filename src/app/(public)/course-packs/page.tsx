import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { Button, EmptyState, Input, Select, Tag } from "@/components/ui";
import { isUuid } from "@/lib/packs/access";
import { validYearLabel } from "@/lib/packs/constants";
import { listPackRows, packYears, type PackListRow } from "@/lib/packs/queries";
import { currentAcademicYear } from "@/lib/settings";

export const metadata = {
  title: "Course packs",
  description: "Notes, slides, question papers and assignments for each subject, collected by the library.",
};

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function PackCard({ p }: { p: PackListRow }) {
  const visible = p.itemCount - p.hiddenCount;
  return (
    <li>
      <Link
        href={`/course-packs/${p.id}`}
        className="flex h-full flex-col gap-2 rounded-[6px] border border-line bg-surface p-4 transition-colors hover:border-rose focus-visible:outline-2"
      >
        <span className="font-display text-lg font-bold text-ink">{p.title}</span>
        <span className="text-sm text-muted">
          {p.subjectCode} · {p.departmentCode} · Semester {p.semester}
        </span>
        <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-sm">
          <Tag tone="neutral">{visible} {visible === 1 ? "file" : "files"}</Tag>
          {p.visibility === "campus" && <Tag tone="info">Campus network or sign in</Tag>}
          {p.archived && <Tag tone="neutral">Archived</Tag>}
        </span>
      </Link>
    </li>
  );
}

export default async function PublicCoursePacks({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const current = await currentAcademicYear();
  const rawYear = one(sp.year);
  const year = rawYear && validYearLabel(rawYear) ? rawYear : undefined;
  const dept = one(sp.dept);
  const departmentId = dept && isUuid(dept) ? dept : undefined;
  const sem = z.coerce.number().int().min(1).max(8).safeParse(one(sp.sem));
  const q = z.string().trim().max(100).safeParse(one(sp.q) ?? "");
  const filtering = !!(year || departmentId || sem.success || (q.success && q.data));

  const db = await getDb();
  const [rows, years, departments] = await Promise.all([
    listPackRows({ year, departmentId, semester: sem.success ? sem.data : undefined, q: q.success ? q.data : undefined, visibilities: ["public", "campus"] }),
    packYears(),
    db.select({ id: schema.departments.id, code: schema.departments.code, name: schema.departments.name }).from(schema.departments).where(and(isNull(schema.departments.deletedAt), eq(schema.departments.status, "active"))).orderBy(asc(schema.departments.code)),
  ]);
  // an empty pack is not worth a visitor's click
  const shown = rows.filter((r) => r.itemCount - r.hiddenCount > 0);
  const now = shown.filter((r) => !r.archived && r.academicYear === current);
  const earlier = shown.filter((r) => r.archived || r.academicYear !== current);
  const earlierYears = [...new Set(earlier.map((r) => r.academicYear))];

  return (
    <div className="container-x py-8 md:py-12">
      <h1 className="font-display text-3xl font-bold text-ink md:text-4xl">Course packs</h1>
      <p className="mt-2 max-w-2xl text-muted">Notes, slides, question papers and assignments for each subject, collected by the library. Some packs open only on the college network or after you sign in.</p>

      <form method="get" className="mt-6 grid gap-3 rounded-[6px] border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.2fr_0.7fr_0.8fr_auto] lg:items-end">
        <div className="space-y-1.5">
          <label htmlFor="q" className="font-ui block text-sm font-semibold text-ink">Subject name</label>
          <Input id="q" name="q" defaultValue={q.success ? q.data : ""} placeholder="For example: Operating Systems" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="dept" className="font-ui block text-sm font-semibold text-ink">Department</label>
          <Select id="dept" name="dept" defaultValue={departmentId ?? ""}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.code} - {d.name}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sem" className="font-ui block text-sm font-semibold text-ink">Semester</label>
          <Select id="sem" name="sem" defaultValue={sem.success ? String(sem.data) : ""}>
            <option value="">Any</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="year" className="font-ui block text-sm font-semibold text-ink">Year</label>
          <Select id="year" name="year" defaultValue={year ?? ""}>
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        </div>
        <div className="flex gap-2">
          <Button type="submit">Search</Button>
          {filtering && (
            <Link href="/course-packs" className="font-ui inline-flex min-h-10 items-center px-3 text-sm font-semibold text-sky underline">
              Clear
            </Link>
          )}
        </div>
      </form>

      <section aria-labelledby="current" className="mt-10">
        <h2 id="current" className="font-display mb-4 text-2xl font-bold text-ink">Current year, {current}</h2>
        {now.length === 0 ? (
          <EmptyState title="No course packs found">{filtering ? "Try fewer filters or another spelling." : "Course packs for this year will appear here as staff add material."}</EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{now.map((p) => <PackCard key={p.id} p={p} />)}</ul>
        )}
      </section>

      {earlier.length > 0 && (
        <section aria-labelledby="earlier" className="mt-12">
          <h2 id="earlier" className="font-display mb-1 text-2xl font-bold text-ink">Earlier years</h2>
          <p className="mb-4 text-muted">Archived material stays available, grouped by academic year.</p>
          <div className="space-y-8">
            {earlierYears.map((y) => (
              <div key={y}>
                <h3 className="font-ui mb-3 text-base font-bold text-ink">{y}</h3>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {earlier.filter((r) => r.academicYear === y).map((p) => <PackCard key={p.id} p={p} />)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
