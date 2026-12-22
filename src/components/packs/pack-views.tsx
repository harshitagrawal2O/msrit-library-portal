import Link from "next/link";
import { Download } from "lucide-react";
import { EmptyState, Select, Input, Button, Tag, TableWrap, fmtBytes, fmtDate } from "@/components/ui";
import { COURSE_PACK_SECTIONS, type CoursePackSection } from "@/db/schema";
import { SECTION_LABEL, VISIBILITY_LABEL, fileTypeLabel } from "@/lib/packs/constants";
import type { PackListRow } from "@/lib/packs/queries";
import type { ItemView } from "@/lib/packs/types";

export function VisibilityTag({ visibility }: { visibility: "public" | "campus" | "hidden" }) {
  return <Tag tone={visibility === "public" ? "ok" : visibility === "campus" ? "info" : "warn"}>{VISIBILITY_LABEL[visibility]}</Tag>;
}

/** Packs as a table on wide screens. `href` builds the detail link for the role. */
export function PackTable({ rows, href, showDepartment = true }: { rows: PackListRow[]; href: (id: string) => string; showDepartment?: boolean }) {
  if (rows.length === 0) return <EmptyState title="No course packs found">Try other filters, or create a pack for a subject.</EmptyState>;
  return (
    <TableWrap>
      <thead>
        <tr>
          <th scope="col">Subject</th>
          {showDepartment && <th scope="col">Department</th>}
          <th scope="col">Sem</th>
          <th scope="col">Year</th>
          <th scope="col">Files</th>
          <th scope="col">Who can open</th>
          <th scope="col" className="relative">
            <span className="sr-only">Open</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <Link href={href(r.id)} className="font-ui font-semibold text-sky underline-offset-2 hover:underline">
                {r.title}
              </Link>
              <div className="text-xs text-muted">
                {r.subjectCode}
                {r.title !== r.subjectName ? ` · ${r.subjectName}` : ""}
              </div>
            </td>
            {showDepartment && <td>{r.departmentCode}</td>}
            <td>{r.semester}</td>
            <td className="whitespace-nowrap">
              {r.academicYear} {r.archived && <Tag tone="neutral">Archived</Tag>}
            </td>
            <td>
              {r.itemCount}
              {r.hiddenCount > 0 && <span className="text-xs text-muted"> ({r.hiddenCount} hidden)</span>}
            </td>
            <td>
              <VisibilityTag visibility={r.visibility} />
            </td>
            <td className="text-right">
              <Link href={href(r.id)} className="font-ui text-sm font-semibold text-sky underline">
                Open
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

/** GET filter bar. Values are read back on the server with zod, never trusted. */
export function PackFilters({
  years,
  departments,
  values,
  showDepartment = true,
}: {
  years: string[];
  departments: { id: string; code: string; name: string }[];
  values: { year?: string; departmentId?: string; q?: string };
  showDepartment?: boolean;
}) {
  return (
    <form method="get" className="mb-5 grid gap-3 rounded-[6px] border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_auto] lg:items-end">
      <div className="space-y-1.5">
        <label htmlFor="f-year" className="font-ui block text-sm font-semibold text-ink">
          Academic year
        </label>
        <Select id="f-year" name="year" defaultValue={values.year ?? "all"}>
          <option value="all">All years</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </Select>
      </div>
      {showDepartment ? (
        <div className="space-y-1.5">
          <label htmlFor="f-dept" className="font-ui block text-sm font-semibold text-ink">
            Department
          </label>
          <Select id="f-dept" name="dept" defaultValue={values.departmentId ?? ""}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} - {d.name}
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <span />
      )}
      <div className="space-y-1.5">
        <label htmlFor="f-q" className="font-ui block text-sm font-semibold text-ink">
          Subject name
        </label>
        <Input id="f-q" name="q" defaultValue={values.q ?? ""} placeholder="Search by name" />
      </div>
      <div className="flex gap-2">
        <Button type="submit">Filter</Button>
        <Link href="?" className="font-ui inline-flex min-h-10 items-center px-3 text-sm font-semibold text-sky underline">
          Clear
        </Link>
      </div>
    </form>
  );
}

/** Read-only list of a pack's files by section, with who uploaded what (HOD-4). */
export function PackFilesReadOnly({ items }: { items: ItemView[] }) {
  const sections: CoursePackSection[] = [...COURSE_PACK_SECTIONS];
  return (
    <div className="space-y-5">
      {sections.map((key) => {
        const list = items.filter((i) => i.section === key);
        return (
          <section key={key} aria-labelledby={`ro-${key}`} className="rounded-[6px] border border-line bg-surface">
            <h2 id={`ro-${key}`} className="font-display border-b border-line px-4 py-3 text-lg font-bold text-ink">
              {SECTION_LABEL[key]} <span className="font-ui text-sm font-semibold text-muted">({list.length})</span>
            </h2>
            {list.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted">No files in this section.</p>
            ) : (
              <ul className="divide-y divide-line">
                {list.map((i) => (
                  <li key={i.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={`/files/pack/${i.id}`} target="_blank" rel="noopener" className="font-ui break-words font-semibold text-sky underline-offset-2 hover:underline">
                        {i.title}
                      </a>
                      {!i.visible && <Tag tone="warn">Hidden from readers</Tag>}
                      {i.section === "sample_answers" && i.usn && <Tag tone="neutral">{i.showUsn ? `USN shown: ${i.usn}` : "USN hidden"}</Tag>}
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      {[fileTypeLabel(i.fileType), i.unit, i.fileName, fmtBytes(i.sizeBytes)].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-sm text-muted">
                      Uploaded by {i.uploadedBy} on {fmtDate(i.uploadedAt)}
                      {i.previous.length > 0 && `, version ${i.previous.length + 1} (replaced ${fmtDate(i.previous[i.previous.length - 1].replacedAt)}${i.previous[i.previous.length - 1].replacedBy ? ` by ${i.previous[i.previous.length - 1].replacedBy}` : ""})`}
                    </p>
                    <a href={`/files/pack/${i.id}?download=1`} className="mt-1 inline-flex min-h-8 items-center gap-1 text-sm text-sky underline">
                      <Download size={14} aria-hidden /> Download
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
