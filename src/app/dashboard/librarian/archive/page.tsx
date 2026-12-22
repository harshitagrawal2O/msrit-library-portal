import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Button, Card, EmptyState, Field, PageHeading, Select, TableWrap, Tag, fmtBytes, fmtDate } from "@/components/ui";
import { requireRole } from "@/lib/auth/guards";
import { getClosedRequestsWithSubmissions } from "@/lib/classroom/queries";

export const metadata = { title: "Submissions archive" };
export const dynamic = "force-dynamic";

type SP = { department?: string; subject?: string; staff?: string; semester?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ArchivePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireRole(["librarian", "super_admin"]);
  const sp = await searchParams;
  const db = await getDb();
  const [departments, subjects, staff] = await Promise.all([
    db.select().from(schema.departments).where(isNull(schema.departments.deletedAt)).orderBy(asc(schema.departments.code)),
    db.select().from(schema.subjects).where(isNull(schema.subjects.deletedAt)).orderBy(asc(schema.subjects.code)),
    db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(and(eq(schema.users.role, "staff"), isNull(schema.users.deletedAt))).orderBy(asc(schema.users.name)),
  ]);
  const semester = Number(sp.semester);
  const rows = await getClosedRequestsWithSubmissions({
    departmentId: sp.department && uuid.test(sp.department) ? sp.department : undefined,
    subjectId: sp.subject && uuid.test(sp.subject) ? sp.subject : undefined,
    staffId: sp.staff && uuid.test(sp.staff) ? sp.staff : undefined,
    semester: Number.isInteger(semester) && semester >= 1 && semester <= 12 ? semester : undefined,
  });
  const filtered = !!(sp.department || sp.subject || sp.staff || sp.semester);

  return (
    <>
      <PageHeading title="Submissions archive" lead="Every closed submission request. Open one to download it as a ZIP or add student answers to a course pack." />
      <Card className="mb-6">
        <form method="get" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <Field label="Department" htmlFor="department">
            <Select id="department" name="department" defaultValue={sp.department ?? ""}>
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.code}</option>
              ))}
            </Select>
          </Field>
          <Field label="Subject" htmlFor="subject">
            <Select id="subject" name="subject" defaultValue={sp.subject ?? ""}>
              <option value="">All subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.code} {s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Staff" htmlFor="staff">
            <Select id="staff" name="staff" defaultValue={sp.staff ?? ""}>
              <option value="">All staff</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Semester" htmlFor="semester">
            <Select id="semester" name="semester" defaultValue={sp.semester ?? ""}>
              <option value="">All semesters</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </Field>
          <div className="flex gap-2">
            <Button type="submit">Filter</Button>
            {filtered && (
              <Link href="/dashboard/librarian/archive" className="font-ui inline-flex min-h-11 items-center px-3 text-sm font-semibold text-sky underline">
                Clear
              </Link>
            )}
          </div>
        </form>
      </Card>

      {rows.length === 0 ? (
        <EmptyState title={filtered ? "No closed requests match these filters" : "No closed requests yet"}>
          Requests appear here after the staff member closes them or their deadline passes.
        </EmptyState>
      ) : (
        <TableWrap>
            <thead>
              <tr className="font-ui border-b border-line text-xs text-muted">
                <th className="px-3 py-2">Request</th>
                <th className="px-3 py-2">Subject</th>
                <th className="px-3 py-2">Staff</th>
                <th className="px-3 py-2">Closed</th>
                <th className="px-3 py-2">Submitted</th>
                <th className="px-3 py-2">Files</th>
                <th className="px-3 py-2"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  <td className="px-3 py-3">
                    <p className="font-ui font-semibold text-ink">{r.title}</p>
                    <p className="text-xs text-muted">{r.code} · {r.academicYear}</p>
                  </td>
                  <td className="px-3 py-3">
                    <p>{r.subject.name}</p>
                    <p className="text-xs text-muted">{r.department.code} · {r.subject.code} · Sem {r.subject.semester}</p>
                  </td>
                  <td className="px-3 py-3">{r.staff.name}</td>
                  <td className="px-3 py-3">
                    {fmtDate(r.closedAt)}
                    <div className="mt-1"><Tag tone={r.closedReason === "deadline" ? "warn" : "neutral"}>{r.closedReason === "deadline" ? "At deadline" : "By staff"}</Tag></div>
                  </td>
                  <td className="px-3 py-3">{r.submitted} of {r.enrolled}</td>
                  <td className="px-3 py-3">{r.fileCount} <span className="text-xs text-muted">({fmtBytes(r.totalBytes)})</span></td>
                  <td className="px-3 py-3 text-right">
                    <Link href={`/dashboard/librarian/archive/${r.id}`} className="font-ui font-semibold text-sky underline">Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
        </TableWrap>
      )}
    </>
  );
}
