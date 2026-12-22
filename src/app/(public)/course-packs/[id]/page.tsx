import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink, FileText } from "lucide-react";
import { Alert, Tag, fmtBytes, fmtDate } from "@/components/ui";
import { COURSE_PACK_SECTIONS } from "@/db/schema";
import { getActor } from "@/lib/auth/guards";
import { loadPack, packStaffNames, viewerFacts } from "@/lib/packs/access";
import { SECTION_HELP, SECTION_LABEL, fileTypeLabel } from "@/lib/packs/constants";
import { listPacksForSubject } from "@/lib/packs";
import { packItems } from "@/lib/packs/queries";
import { packDecision } from "@/lib/packs/visibility";
import { requestMeta } from "@/lib/request-meta";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const rec = await loadPack((await params).id);
  // never put a hidden pack's title in the page head
  return { title: rec && rec.pack.visibility !== "hidden" ? `${rec.pack.title} course pack` : "Course pack" };
}

export default async function PublicPackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await loadPack(id);
  if (!rec) notFound();
  const actor = await getActor();
  const meta = await requestMeta();
  const facts = await viewerFacts(actor, rec, meta.ip);
  const decision = packDecision(rec.pack.visibility, facts);
  if (decision === "hidden") notFound();

  const { pack, subject, department } = rec;
  const locked = decision === "campus_denied";
  const [staff, items, others] = await Promise.all([
    packStaffNames(subject.id, pack.academicYear),
    locked ? Promise.resolve([]) : packItems(pack.id, { onlyVisible: true }),
    listPacksForSubject(subject.id),
  ]);
  const otherYears = others.filter((o) => o.id !== pack.id && o.visibility !== "hidden" && o.itemCount - o.hiddenCount > 0);

  return (
    <div className="container-x py-8 md:py-12">
      <p className="mb-3 text-sm">
        <Link href="/course-packs" className="text-sky underline">
          All course packs
        </Link>
      </p>
      <h1 className="font-display text-3xl font-bold text-ink md:text-4xl">{pack.title}</h1>
      <dl className="mt-4 grid max-w-3xl gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-ui font-semibold text-ink">Subject code</dt>
          <dd className="text-muted">{subject.code}</dd>
        </div>
        <div>
          <dt className="font-ui font-semibold text-ink">Department</dt>
          <dd className="text-muted">{department.name}</dd>
        </div>
        <div>
          <dt className="font-ui font-semibold text-ink">Semester</dt>
          <dd className="text-muted">{subject.semester}</dd>
        </div>
        <div>
          <dt className="font-ui font-semibold text-ink">Academic year</dt>
          <dd className="text-muted">{pack.academicYear}{pack.archived && " (archived)"}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="font-ui font-semibold text-ink">Staff</dt>
          <dd className="text-muted">{staff.length ? staff.join(", ") : "Not listed"}</dd>
        </div>
      </dl>
      {pack.description && <p className="mt-5 max-w-3xl whitespace-pre-line text-base">{pack.description}</p>}

      <div className="mt-6 space-y-3">
        {pack.visibility === "hidden" && (
          <Alert tone="warn">This pack is hidden from the public. You can see it because you manage it.</Alert>
        )}
        {pack.archived && <Alert tone="info">This is the archived {pack.academicYear} edition. The files are kept for reference and cannot change.</Alert>}
        {locked && (
          <Alert tone="warn">
            <p className="font-semibold">These files are for the college network.</p>
            <p className="mt-1">
              Open this page from a computer on the campus network, or{" "}
              <Link href={`/login?next=${encodeURIComponent(`/course-packs/${pack.id}`)}`} className="font-semibold underline">
                sign in
              </Link>{" "}
              to see them.
            </p>
          </Alert>
        )}
      </div>

      {!locked && (
        <div className="mt-8 space-y-8">
          {items.length === 0 && <p className="text-muted">No files have been added yet.</p>}
          {COURSE_PACK_SECTIONS.map((key) => {
            const list = items.filter((i) => i.section === key);
            if (!list.length) return null;
            return (
              <section key={key} aria-labelledby={`s-${key}`}>
                <h2 id={`s-${key}`} className="font-display text-2xl font-bold text-ink">{SECTION_LABEL[key]}</h2>
                <p className="mb-3 text-sm text-muted">{SECTION_HELP[key]}</p>
                <ul className="divide-y divide-line rounded-[6px] border border-line bg-surface">
                  {list.map((i) => (
                    <li key={i.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <FileText size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                        <div className="min-w-0">
                          <p className="font-ui break-words font-semibold text-ink">{i.title}</p>
                          <p className="text-sm text-muted">
                            {[fileTypeLabel(i.fileType), i.unit, fmtBytes(i.sizeBytes), `Added ${fmtDate(i.uploadedAt)}`].filter(Boolean).join(" · ")}
                          </p>
                          {key === "sample_answers" && (
                            <p className="text-sm text-muted">
                              Student work{i.showUsn && i.usn ? <> by <span className="font-semibold">{i.usn}</span></> : null}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-2 pl-8 sm:pl-0">
                        <a href={`/files/pack/${i.id}`} target="_blank" rel="noopener" className="font-ui inline-flex min-h-10 items-center gap-1.5 rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                          <ExternalLink size={16} aria-hidden /> Open
                        </a>
                        <a href={`/files/pack/${i.id}?download=1`} className="font-ui inline-flex min-h-10 items-center gap-1.5 rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                          <Download size={16} aria-hidden /> Download
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {otherYears.length > 0 && (
        <section className="mt-12" aria-labelledby="other-years">
          <h2 id="other-years" className="font-display text-xl font-bold text-ink">Other years for this subject</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {otherYears.map((o) => (
              <li key={o.id}>
                <Link href={`/course-packs/${o.id}`} className="font-ui inline-flex min-h-10 items-center gap-2 rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                  {o.academicYear} {o.archived && <Tag tone="neutral">Archived</Tag>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
