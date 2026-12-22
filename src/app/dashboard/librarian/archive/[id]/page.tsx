import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Button, Card, EmptyState, Field, LinkButton, PageHeading, Select, TableWrap, Tag, fmtDateTime } from "@/components/ui";
import { addToPackAction } from "@/lib/archive/actions";
import { ensure, requireRole } from "@/lib/auth/guards";
import { getRequestTracker } from "@/lib/classroom/queries";
import { listPacksForSubject } from "@/lib/packs";
import { can } from "@/lib/permissions";
import { currentAcademicYear } from "@/lib/settings";

export const metadata = { title: "Archived request" };
export const dynamic = "force-dynamic";

const SECTIONS = [
  ["sample_answers", "Sample answers"],
  ["model_answers", "Model answers"],
  ["assignments", "Assignments"],
  ["notes", "Notes"],
  ["ppt", "Slides"],
  ["question_papers", "Question papers"],
] as const;

export default async function ArchiveRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ added?: string; skipped?: string; pack?: string; error?: string }>;
}) {
  const actor = await requireRole(["librarian", "super_admin"]);
  const { id } = await params;
  const sp = await searchParams;
  const t = await getRequestTracker(id);
  if (!t) notFound();
  const { request: full, rows } = t;
  ensure(can.viewRequest(actor, { staffId: full.req.staffId, status: full.req.status }, full.dept.id));

  const [packs, year] = await Promise.all([listPacksForSubject(full.subject.id), currentAcademicYear()]);
  const open = packs.filter((p) => !p.archived);
  const hasCurrent = open.some((p) => p.academicYear === year);
  const submitted = rows.filter((r) => r.versions.length > 0);

  return (
    <>
      <PageHeading title={full.req.title} lead={`${full.subject.code} ${full.subject.name} · ${full.dept.code} · ${full.staff.name} · request ${full.req.code}`}>
        <LinkButton href={`/files/submission/zip/${full.req.id}`} variant="secondary">Download ZIP, all versions</LinkButton>
        <LinkButton href={`/files/submission/zip/${full.req.id}?mode=latest`} variant="secondary">ZIP, latest only</LinkButton>
        <LinkButton href={`/files/submission/tracker/${full.req.id}`} variant="secondary">Tracker CSV</LinkButton>
      </PageHeading>
      <p className="-mt-2 mb-6 text-sm">
        <Link href="/dashboard/librarian/archive" className="text-sky underline">Back to the archive</Link>
      </p>

      {sp.added !== undefined && (
        <Alert tone="ok" className="mb-4">
          Added {sp.added} {sp.added === "1" ? "submission" : "submissions"} to the course pack.
          {Number(sp.skipped) > 0 && ` ${sp.skipped} already in the pack, left out.`}{" "}
          {sp.pack && <Link href={`/dashboard/librarian/course-packs/${sp.pack}`} className="underline">Open the pack</Link>}
        </Alert>
      )}
      {sp.error && <Alert tone="error" className="mb-4">{sp.error}</Alert>}

      {submitted.length === 0 ? (
        <EmptyState title="Nobody submitted anything for this request" />
      ) : (
        <form action={addToPackAction}>
          <input type="hidden" name="requestId" value={full.req.id} />
          <Card className="mb-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-ink">Add to a course pack</h2>
            <p className="text-sm text-muted">Each student&apos;s newest version is copied. The original stays in the archive.</p>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Course pack" htmlFor="packId">
                <Select id="packId" name="packId" required defaultValue={open.find((p) => p.academicYear === year)?.id ?? (hasCurrent ? "" : "new")}>
                  {open.map((p) => (
                    <option key={p.id} value={p.id}>{p.title} ({p.academicYear})</option>
                  ))}
                  {!hasCurrent && <option value="new">New pack for {year}</option>}
                </Select>
              </Field>
              <Field label="Section" htmlFor="section">
                <Select id="section" name="section" defaultValue="sample_answers">
                  {SECTIONS.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Student USNs" htmlFor="usnMode" hint="Hidden files are titled Student answer 1, 2 and so on.">
                <Select id="usnMode" name="usnMode" defaultValue="hide">
                  <option value="hide">Hide USNs</option>
                  <option value="show">Show USNs</option>
                </Select>
              </Field>
            </div>
            <fieldset className="flex flex-wrap gap-6 text-sm">
              <legend className="font-ui mb-1 text-sm font-semibold text-ink">Which submissions</legend>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="scope" value="selected" defaultChecked /> Only the ones ticked below</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" name="scope" value="all" /> All {submitted.length} submissions</label>
            </fieldset>
            <Button type="submit">Add to pack</Button>
          </Card>

          <TableWrap>
              <thead>
                <tr className="font-ui border-b border-line text-xs text-muted">
                  <th className="px-3 py-2">Add</th>
                  <th className="px-3 py-2">USN</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Newest version</th>
                  <th className="px-3 py-2">Files</th>
                </tr>
              </thead>
              <tbody>
                {submitted.map((r) => {
                  const v = r.versions[0];
                  return (
                    <tr key={r.usn} className="border-b border-line last:border-0">
                      <td className="px-3 py-2">
                        <input type="checkbox" name="usn" value={r.usn} aria-label={`Add ${r.usn}`} className="size-5" />
                      </td>
                      <td className="font-ui px-3 py-2 font-semibold text-ink">{r.usn}</td>
                      <td className="px-3 py-2">{r.status === "late" ? <Tag tone="warn">Late</Tag> : <Tag tone="ok">On time</Tag>}</td>
                      <td className="px-3 py-2">v{v.version} <span className="text-xs text-muted">{fmtDateTime(v.receivedAt)}</span></td>
                      <td className="px-3 py-2">
                        {v.files.map((f) => (
                          <a key={f.mediaId} href={`/files/submission/${f.mediaId}`} className="block text-sky underline">{f.downloadName}</a>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
          </TableWrap>
        </form>
      )}
    </>
  );
}
