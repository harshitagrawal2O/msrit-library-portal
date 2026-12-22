import { PackFilters, PackTable } from "@/components/packs/pack-views";
import { PageHeading } from "@/components/ui";
import { requireRole } from "@/lib/auth/guards";
import { parseListFilters } from "@/lib/packs/filters";
import { listPackRows, packYears } from "@/lib/packs/queries";
import { shiftYear } from "@/lib/packs/constants";

export const metadata = { title: "Course packs" };

export default async function HodCoursePacks({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireRole(["hod"]);
  const f = await parseListFilters(await searchParams);
  // the department comes from the account, never from the query string
  const [rows, years] = await Promise.all([listPackRows({ year: f.year, departmentIds: actor.departmentIds, q: f.q }), packYears()]);
  const yearChoices = [...new Set([...years, shiftYear(f.current, -1), f.current])].sort().reverse();
  return (
    <>
      <PageHeading title="Course packs of your department" lead="A read-only view of the material staff and the library have added for each subject, and who added it." />
      <PackFilters years={yearChoices} departments={[]} values={{ year: f.yearValue, q: f.q }} showDepartment={false} />
      <PackTable rows={rows} href={(id) => `/dashboard/hod/course-packs/${id}`} showDepartment={false} />
    </>
  );
}
