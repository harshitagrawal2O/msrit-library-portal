import Link from "next/link";
import { Alert, Card, Field, Input, Select, buttonClass, fmtDateTime } from "@/components/ui";
import { toIstInput } from "@/lib/classroom/config";
import { getTracker, questionFilesOf, type RequestFull } from "@/lib/classroom/queries";
import { qrDataUrl, studentLink } from "@/lib/classroom/qr";
import { ShareLink } from "./copy-button";
import { AddUsnsForm, CloseReopen, EditRequestForm, QuestionFilesManager } from "./request-controls";
import { StatusTag } from "./request-list";
import { Tracker } from "./tracker";

const FILTERS = [
  ["all", "Everyone"],
  ["pending", "Not submitted"],
  ["submitted", "Submitted"],
  ["late", "Late"],
] as const;

/**
 * Request page shared by staff (can edit) and the HOD (read-only, HOD-4). The page that calls this has already
 * checked can.viewRequest; `readOnly` hides every control, and the actions behind them re-check the owner anyway.
 */
export async function RequestDetail({
  full,
  base,
  readOnly,
  q,
  filter,
  created,
}: {
  full: RequestFull;
  base: string;
  readOnly: boolean;
  q: string;
  filter: string;
  created?: boolean;
}) {
  const { req, subject, dept, staff } = full;
  const all = await getTracker(full);
  const questionFiles = await questionFilesOf(req.id);
  const counts = {
    total: all.filter((r) => r.enrolled).length,
    submitted: all.filter((r) => r.status !== "pending").length,
    late: all.filter((r) => r.status === "late").length,
    pending: all.filter((r) => r.status === "pending" && r.enrolled).length,
  };
  const needle = q.trim().toUpperCase();
  const rows = all.filter((r) => (!needle || r.usn.includes(needle)) && (filter === "all" || r.status === filter));
  const link = studentLink(req.code);
  const showShare = !readOnly && req.status === "open";
  const qr = showShare ? await qrDataUrl(link) : null;
  const types = (req.allowedTypes as string[]).map((t) => t.toUpperCase()).join(", ");
  const hasFiles = all.some((r) => r.versions.length > 0);
  const downloadsOk = hasFiles;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-ui text-sm text-muted">
            <Link href={base} className="underline">
              Submission requests
            </Link>
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-ink md:text-3xl">{req.title}</h1>
          <p className="mt-1 text-muted">
            {subject.code} {subject.name}. {staff.name}, {dept.code}.
          </p>
        </div>
        <StatusTag status={req.status} reason={req.closedReason} />
      </div>

      {created && (
        <Alert tone="ok">
          The request is ready. Share the link or QR code below with your students. Only the {counts.total} USNs you listed can submit.
        </Alert>
      )}
      {req.status === "closed" && (
        <Alert tone="info">
          {req.closedReason === "deadline" ? "This request closed itself at its deadline." : "This request was closed."} It accepts no more files and is read-only
          {req.closedAt ? ` (closed ${fmtDateTime(req.closedAt)})` : ""}. The librarian can now see it in the archive.
        </Alert>
      )}

      {showShare && qr && (
        <Card className="grid gap-5 sm:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-ink">Share with students</h2>
            <ShareLink value={link} shareTitle={req.title} />
            <p className="text-sm text-muted">
              Students can also open the Student tab on the login page and type the code <strong className="font-mono">{req.code}</strong>.
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`QR code for ${link}`} width={160} height={160} className="size-40 rounded-[4px] border border-line bg-white p-1" />
        </Card>
      )}
      {readOnly && (
        <p className="text-sm text-muted">
          Link code <span className="font-mono">{req.code}</span>. This page is read-only: only the staff member who created the request can change it.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Enrolled", counts.total],
          ["Submitted", counts.submitted],
          ["Late", counts.late],
          ["Not submitted", counts.pending],
        ].map(([label, n]) => (
          <div key={label} className="rounded-[6px] border border-line bg-surface p-3">
            <p className="font-display text-2xl font-bold text-ink">{n}</p>
            <p className="font-ui text-xs font-semibold text-muted">{label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-display text-lg font-bold text-ink">The request</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Due</dt>
            <dd>{fmtDateTime(req.dueAt)} (India time)</dd>
            <dt className="text-muted">After deadline</dt>
            <dd>{req.latePolicy === "block" ? "New uploads are blocked" : "Late uploads are accepted and marked Late"}</dd>
            <dt className="text-muted">File types</dt>
            <dd>{types}</dd>
            <dt className="text-muted">Limits</dt>
            <dd>
              {req.maxSizeMb} MB per file, {req.maxFiles} file{req.maxFiles === 1 ? "" : "s"} per upload
            </dd>
          </dl>
          {readOnly || req.status === "closed" ? (
            <div>
              <h3 className="font-ui text-sm font-semibold text-ink">Question</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm">{req.questionText || "No text."}</p>
            </div>
          ) : (
            <EditRequestForm id={req.id} title={req.title} questionText={req.questionText} dueAt={toIstInput(req.dueAt)} />
          )}
          <div>
            <h3 className="font-ui mb-2 text-sm font-semibold text-ink">Question files</h3>
            <QuestionFilesManager id={req.id} files={questionFiles.map((f) => ({ id: f.id, name: f.name }))} canEdit={!readOnly && req.status === "open"} />
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="space-y-3">
            <h2 className="font-display text-lg font-bold text-ink">Downloads</h2>
            {downloadsOk ? (
              <div className="flex flex-wrap gap-2">
                <a className={buttonClass("secondary")} href={`/files/submission/zip/${req.id}?mode=latest`}>
                  ZIP, latest versions
                </a>
                <a className={buttonClass("secondary")} href={`/files/submission/zip/${req.id}`}>
                  ZIP, every version
                </a>
                <a className={buttonClass("secondary")} href={`/files/submission/tracker/${req.id}`}>
                  Tracker as CSV
                </a>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted">Nothing has been submitted yet. The tracker CSV is available now.</p>
                <a className={buttonClass("secondary")} href={`/files/submission/tracker/${req.id}`}>
                  Tracker as CSV
                </a>
              </div>
            )}
            <p className="text-sm text-muted">Files are named USN_{req.code}_v1.pdf, USN_{req.code}_v2.pdf and so on.</p>
          </Card>
          {!readOnly && (
            <Card className="space-y-3">
              <h2 className="font-display text-lg font-bold text-ink">{req.status === "open" ? "Close this request" : "Request closed"}</h2>
              {req.status === "open" && <p className="text-sm text-muted">Closing stops all uploads and sends the request to the librarian&apos;s archive.</p>}
              {req.status === "closed" && req.closedReason === "deadline" && <p className="text-sm text-muted">A request that closed at its deadline cannot be reopened.</p>}
              <CloseReopen id={req.id} status={req.status} canReopen={req.closedReason === "manual" && (req.latePolicy === "accept_late" || req.dueAt.getTime() > Date.now())} />
            </Card>
          )}
          {!readOnly && req.status === "open" && (
            <Card>
              <AddUsnsForm id={req.id} />
            </Card>
          )}
        </div>
      </div>

      <section aria-labelledby="tracker-h" className="space-y-3">
        <h2 id="tracker-h" className="font-display text-xl font-bold text-ink">
          Tracker
        </h2>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <Field label="Find a USN" htmlFor="q">
              <Input id="q" name="q" defaultValue={q} placeholder="1MS23CI0" autoComplete="off" />
            </Field>
          </div>
          <div className="w-44">
            <Field label="Show" htmlFor="f">
              <Select id="f" name="filter" defaultValue={filter}>
                {FILTERS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <button className={buttonClass("secondary")} type="submit">
            Apply
          </button>
          {(q || filter !== "all") && (
            <Link href={`${base}/${req.id}`} className={buttonClass("ghost")}>
              Clear
            </Link>
          )}
        </form>
        <p className="text-sm text-muted">
          Showing {rows.length} of {all.length}. {counts.submitted} of {counts.total} enrolled have submitted.
        </p>
        <Tracker rows={rows} requestId={req.id} canEdit={!readOnly && req.status === "open"} total={all.length} />
      </section>
    </div>
  );
}
