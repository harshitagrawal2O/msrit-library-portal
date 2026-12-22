import Link from "next/link";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Alert, Button, Card, Tag, buttonClass, fmtBytes, fmtDateTime } from "@/components/ui";
import { UsnForm } from "@/components/classroom/usn-form";
import { Uploader } from "@/components/classroom/uploader";
import { getDb, schema } from "@/db";
import { getRequestByCode, questionFilesOf } from "@/lib/classroom/queries";
import { changeUsnAction } from "@/lib/classroom/student-actions";
import { getStudentSession } from "@/lib/classroom/student-session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Submit your work" };

export default async function StudentPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ step?: string }> }) {
  const { code } = await params;
  const sp = await searchParams;
  const full = await getRequestByCode(code);

  if (!full) {
    return (
      <Card className="space-y-2">
        <h1 className="font-display text-xl font-bold text-ink">This link was not found</h1>
        <p className="text-muted">Check that you copied the whole link or code, or ask your teacher to send it again.</p>
      </Card>
    );
  }
  const { req, subject, staff } = full;
  const open = req.status === "open";
  const late = open && Date.now() > req.dueAt.getTime();

  const header = (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-ui text-sm text-muted">
            {subject.code} {subject.name}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold leading-tight text-ink">{req.title}</h1>
        </div>
        {open ? <Tag tone="ok">Open</Tag> : <Tag tone="neutral">Closed</Tag>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">From</dt>
        <dd>{staff.name}</dd>
        <dt className="text-muted">Due</dt>
        <dd>{fmtDateTime(req.dueAt)}</dd>
      </dl>
    </Card>
  );

  if (!open) {
    return (
      <>
        {header}
        <Alert tone="info">
          <p className="font-semibold">This submission is closed.</p>
          <p className="mt-1">It is not accepting files any more. If you think you should still be able to submit, ask {staff.name}.</p>
        </Alert>
      </>
    );
  }

  const session = await getStudentSession(req.code);
  if (!session) {
    return (
      <>
        {header}
        <Card className="space-y-4">
          <h2 className="font-display text-lg font-bold text-ink">Enter your USN to start</h2>
          <UsnForm code={req.code} />
        </Card>
      </>
    );
  }

  const db = await getDb();
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.requestId, req.id), eq(schema.enrollments.usn, session.usn)))
    .limit(1);
  if (!enrolled) {
    return (
      <>
        {header}
        <Alert tone="error">This USN isn&apos;t enrolled for this submission.</Alert>
        <form action={changeUsnAction.bind(null, req.code)}>
          <Button type="submit" variant="secondary" className="min-h-12 w-full">
            Use a different USN
          </Button>
        </form>
      </>
    );
  }

  const mine = await db
    .select({ version: schema.submissions.version, receivedAt: schema.submissions.receivedAt, receiptCode: schema.submissions.receiptCode, isLate: schema.submissions.isLate })
    .from(schema.submissions)
    .where(and(eq(schema.submissions.requestId, req.id), eq(schema.submissions.usn, session.usn), isNull(schema.submissions.deletedAt)))
    .orderBy(desc(schema.submissions.version));

  const who = (
    <div className="font-ui flex flex-wrap items-center gap-x-2 text-sm">
      <span>
        Submitting as <strong className="font-mono">{session.usn}</strong>.
      </span>
      <form action={changeUsnAction.bind(null, req.code)}>
        <button type="submit" className="min-h-10 underline">
          Not you?
        </button>
      </form>
    </div>
  );

  if (sp.step === "upload") {
    return (
      <>
        {header}
        {who}
        <Card className="space-y-4">
          <h2 className="font-display text-lg font-bold text-ink">Upload your work</h2>
          <Uploader
            code={req.code}
            allowedTypes={req.allowedTypes as string[]}
            maxSizeMb={req.maxSizeMb}
            maxFiles={req.maxFiles}
            late={late}
            lastVersion={mine[0]?.version ?? 0}
          />
        </Card>
        <p className="text-center text-sm">
          <Link href={`/s/${req.code}`} className="underline">
            Back to the question
          </Link>
        </p>
      </>
    );
  }

  const qfiles = await questionFilesOf(req.id);
  return (
    <>
      {header}
      {who}
      {late && <Alert tone="warn">The deadline has passed. You can still upload, and your work will be marked Late.</Alert>}
      <Card className="space-y-4">
        <h2 className="font-display text-lg font-bold text-ink">The question</h2>
        {req.questionText ? <p className="whitespace-pre-wrap text-base leading-relaxed">{req.questionText}</p> : <p className="text-muted">Your teacher has not written any instructions.</p>}
        {qfiles.length > 0 && (
          <div>
            <h3 className="font-ui mb-2 text-sm font-semibold text-ink">Question files</h3>
            <ul className="space-y-2">
              {qfiles.map((f) => (
                <li key={f.id}>
                  <a href={`/s/${req.code}/q/${f.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-[4px] border border-line bg-paper-2 px-3 py-2 text-sm font-semibold text-sky hover:bg-paper">
                    <span className="min-w-0 truncate">{f.name}</span>
                    <span className="font-ui shrink-0 text-xs font-normal text-muted">Download, {fmtBytes(f.sizeBytes)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      {mine.length > 0 && (
        <Alert tone="ok">
          You have submitted {mine.length} version{mine.length === 1 ? "" : "s"}. The latest is version {mine[0].version}, received {fmtDateTime(mine[0].receivedAt)}. Receipt{" "}
          <Link href={`/s/${req.code}/done/${mine[0].receiptCode}`} className="font-mono font-semibold underline">
            {mine[0].receiptCode}
          </Link>
          .
        </Alert>
      )}
      <Link href={`/s/${req.code}?step=upload`} className={buttonClass("primary", "min-h-12 w-full text-base")}>
        {mine.length ? "Submit a new version" : "Continue to upload"}
      </Link>
    </>
  );
}
