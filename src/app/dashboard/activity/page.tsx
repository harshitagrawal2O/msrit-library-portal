import Link from "next/link";
import { Button, EmptyState, Field, Input, PageHeading, Select, TableWrap, fmtDateTime } from "@/components/ui";
import { firstParam } from "@/components/accounts/shared";
import { PAGE_SIZE, actionLabel, queryActivity, visibleActions, visibleDepartments, type ActivityFilters } from "@/lib/accounts/activity";
import { ensure, requireActor } from "@/lib/auth/guards";
import { auditScope, can } from "@/lib/permissions";

export const metadata = { title: "Activity log" };

type SP = Record<string, string | string[] | undefined>;

const SCOPE_TEXT = {
  all: "Everything that happened in the portal.",
  dept: "Changes in your department.",
  own: "Your own actions.",
} as const;

function summarize(details: unknown): string {
  if (!details || typeof details !== "object") return "";
  const d = details as Record<string, unknown>;
  const bits: string[] = [];
  for (const k of ["title", "name", "email", "code", "subject", "year", "file", "from", "to", "statusTo", "packsArchived", "requestsClosed"]) {
    const v = d[k];
    if (v == null || v === "") continue;
    bits.push(`${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  }
  return bits.join(" | ").slice(0, 220);
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<SP> }) {
  const actor = await requireActor();
  ensure(can.viewAudit(actor));
  const sp = await searchParams;
  const filters: ActivityFilters = {
    from: firstParam(sp.from) || undefined,
    to: firstParam(sp.to) || undefined,
    action: firstParam(sp.action) || undefined,
    actor: firstParam(sp.actor) || undefined,
    departmentId: firstParam(sp.dept) || undefined,
  };
  const page = Math.max(1, Number(firstParam(sp.page)) || 1);
  const scope = auditScope(actor);
  const [{ rows, total }, actions, departments] = await Promise.all([queryActivity(actor, filters, page), visibleActions(actor), visibleDepartments(actor)]);
  const deptById = new Map(departments.map((d) => [d.id, d.code]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ from: filters.from, to: filters.to, action: filters.action, actor: filters.actor, dept: filters.departmentId })) if (v) p.set(k, v);
    for (const [k, v] of Object.entries(extra)) p.set(k, String(v));
    return p.toString();
  };

  return (
    <>
      <PageHeading title="Activity log" lead={`${SCOPE_TEXT[scope.kind]} Newest first.`}>
        <Link href={`/dashboard/activity/export?${qs({})}`} prefetch={false} className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
          Download as CSV
        </Link>
      </PageHeading>

      <form method="get" className="mb-6 grid gap-3 rounded-[6px] border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[repeat(5,1fr)_auto] xl:items-end">
        <Field label="From date" htmlFor="a-from">
          <Input id="a-from" type="date" name="from" defaultValue={filters.from ?? ""} />
        </Field>
        <Field label="To date" htmlFor="a-to">
          <Input id="a-to" type="date" name="to" defaultValue={filters.to ?? ""} />
        </Field>
        <Field label="What happened" htmlFor="a-action">
          <Select id="a-action" name="action" defaultValue={filters.action ?? ""}>
            <option value="">Anything</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {actionLabel(a)}
              </option>
            ))}
          </Select>
        </Field>
        {scope.kind !== "own" && (
          <Field label="Done by (name)" htmlFor="a-actor">
            <Input id="a-actor" name="actor" defaultValue={filters.actor ?? ""} maxLength={80} autoComplete="off" />
          </Field>
        )}
        {departments.length > 1 && (
          <Field label="Department" htmlFor="a-dept">
            <Select id="a-dept" name="dept" defaultValue={filters.departmentId ?? ""}>
              <option value="">All</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="flex gap-2">
          <Button type="submit" variant="secondary">
            Filter
          </Button>
          <Link href="/dashboard/activity" className="font-ui inline-flex min-h-10 items-center px-3 text-sm font-semibold text-sky underline">
            Clear
          </Link>
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState title="Nothing to show">No activity matches these filters.</EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-muted">
            {total} entr{total === 1 ? "y" : "ies"}, page {page} of {pages}
          </p>
          <TableWrap>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">Dept</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap align-top">{fmtDateTime(r.at)}</td>
                  <td className="align-top">{r.actorLabel}</td>
                  <td className="align-top">
                    {actionLabel(r.action)}
                    <span className="block text-xs text-muted">{r.action}</span>
                  </td>
                  <td className="align-top">{(r.departmentId && deptById.get(r.departmentId)) || ""}</td>
                  <td className="max-w-sm break-words align-top text-xs text-muted">{summarize(r.details)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
              {page > 1 ? (
                <Link href={`/dashboard/activity?${qs({ page: page - 1 })}`} className="font-ui rounded-[4px] border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-paper-2">
                  Newer
                </Link>
              ) : (
                <span />
              )}
              {page < pages ? (
                <Link href={`/dashboard/activity?${qs({ page: page + 1 })}`} className="font-ui rounded-[4px] border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-paper-2">
                  Older
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}
