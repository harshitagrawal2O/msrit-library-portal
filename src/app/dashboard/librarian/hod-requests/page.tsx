import Link from "next/link";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Button, EmptyState, Field, PageHeading, Select, Tag, TableWrap, fmtDateTime } from "@/components/ui";
import { firstParam } from "@/components/accounts/shared";
import { listDepartments } from "@/lib/accounts/queries";
import { requireRole } from "@/lib/auth/guards";
import { HOD_REQUEST_STATUS_LABEL, HOD_REQUEST_STATUS_TONE, HOD_REQUEST_TYPE_LABEL } from "@/lib/accounts/labels";

export const metadata = { title: "HOD requests" };

type SP = Record<string, string | string[] | undefined>;

export default async function HodRequestsInbox({ searchParams }: { searchParams: Promise<SP> }) {
  await requireRole(["librarian", "super_admin"]);
  const sp = await searchParams;
  const status = firstParam(sp.status) ?? "";
  const type = firstParam(sp.type) ?? "";
  const dept = firstParam(sp.dept) ?? "";
  const db = await getDb();
  const departments = await listDepartments({ includeArchived: true });
  const rows = await db
    .select({ r: schema.hodRequests, d: schema.departments })
    .from(schema.hodRequests)
    .innerJoin(schema.departments, eq(schema.departments.id, schema.hodRequests.departmentId))
    .where(
      and(
        isNull(schema.hodRequests.deletedAt),
        status in HOD_REQUEST_STATUS_LABEL ? eq(schema.hodRequests.status, status as "open") : undefined,
        type in HOD_REQUEST_TYPE_LABEL ? eq(schema.hodRequests.type, type as "other") : undefined,
        departments.some((d) => d.id === dept) ? eq(schema.hodRequests.departmentId, dept) : undefined,
      ),
    )
    .orderBy(desc(schema.hodRequests.createdAt))
    .limit(200);

  return (
    <>
      <PageHeading title="Requests from heads of department" lead="Open a request to read it, download attachments, reply and change its status. The head of department is emailed when you save." />
      <form method="get" className="mb-6 grid gap-3 rounded-[6px] border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        <Field label="Status" htmlFor="f-status">
          <Select id="f-status" name="status" defaultValue={status}>
            <option value="">All</option>
            {Object.entries(HOD_REQUEST_STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="About" htmlFor="f-type">
          <Select id="f-type" name="type" defaultValue={type}>
            <option value="">Anything</option>
            {Object.entries(HOD_REQUEST_TYPE_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Department" htmlFor="f-dept">
          <Select id="f-dept" name="dept" defaultValue={dept}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} - {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState title="No requests found">When a head of department sends a request, it appears here.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th scope="col">Received</th>
              <th scope="col">Department</th>
              <th scope="col">About</th>
              <th scope="col">Status</th>
              <th scope="col">Message</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, d }) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</td>
                <td>{d.code}</td>
                <td>{HOD_REQUEST_TYPE_LABEL[r.type]}</td>
                <td>
                  <Tag tone={HOD_REQUEST_STATUS_TONE[r.status]}>{HOD_REQUEST_STATUS_LABEL[r.status]}</Tag>
                </td>
                <td className="max-w-xs truncate">{r.message}</td>
                <td>
                  <Link className="font-ui font-semibold text-sky underline" href={`/dashboard/librarian/hod-requests/${r.id}`}>
                    Open
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
