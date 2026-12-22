import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { Alert, Card, Tag, buttonClass, fmtBytes, fmtDateTime } from "@/components/ui";
import { getDb, schema } from "@/db";
import { getRequestByCode } from "@/lib/classroom/queries";
import { getStudentSession } from "@/lib/classroom/student-session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Submission received" };

/** STU-5 and STU-7: what was received, which version, when, and a receipt code to screenshot. Only for the USN that entered this code. */
export default async function DonePage({ params }: { params: Promise<{ code: string; receipt: string }> }) {
  const { code, receipt } = await params;
  const full = await getRequestByCode(code);
  if (!full) notFound();
  const session = await getStudentSession(full.req.code);
  if (!session) {
    return (
      <Card className="space-y-3">
        <h1 className="font-display text-xl font-bold text-ink">Enter your USN first</h1>
        <p className="text-muted">Your session has ended. Open the submission page and enter your USN to see your receipt again.</p>
        <Link href={`/s/${full.req.code}`} className={buttonClass("primary", "min-h-12 w-full")}>
          Open the submission page
        </Link>
      </Card>
    );
  }
  const db = await getDb();
  const [sub] = await db
    .select()
    .from(schema.submissions)
    .where(
      and(
        eq(schema.submissions.requestId, full.req.id),
        eq(schema.submissions.usn, session.usn),
        eq(schema.submissions.receiptCode, receipt.toUpperCase()),
        isNull(schema.submissions.deletedAt),
      ),
    )
    .limit(1);
  if (!sub) notFound();
  const files = await db
    .select({ name: schema.mediaFiles.originalName, sizeBytes: schema.mediaFiles.sizeBytes })
    .from(schema.submissionFiles)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.submissionFiles.mediaFileId))
    .where(eq(schema.submissionFiles.submissionId, sub.id))
    .orderBy(schema.submissionFiles.order);

  return (
    <>
      <Alert tone="ok">
        <p className="font-semibold">Your work was received.</p>
      </Alert>
      <Card className="space-y-5">
        <div>
          <p className="font-ui text-sm text-muted">
            {full.subject.code} {full.subject.name}
          </p>
          <h1 className="font-display mt-1 text-xl font-bold text-ink">{full.req.title}</h1>
        </div>
        <div className="rounded-[6px] border-2 border-ink bg-paper-2 p-4 text-center">
          <p className="font-ui text-xs font-semibold text-muted">Receipt code. Take a screenshot to keep it.</p>
          <p className="mt-1 font-mono text-3xl font-bold tracking-widest text-ink">{sub.receiptCode}</p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">USN</dt>
          <dd className="font-mono">{sub.usn}</dd>
          <dt className="text-muted">Version</dt>
          <dd>
            {sub.version} {sub.isLate && <Tag tone="warn">Late</Tag>}
          </dd>
          <dt className="text-muted">Received</dt>
          <dd>{fmtDateTime(sub.receivedAt)} (India time)</dd>
          <dt className="text-muted">Files</dt>
          <dd>
            <ul className="space-y-1">
              {files.map((f) => (
                <li key={f.name} className="break-all">
                  {f.name} <span className="text-muted">({fmtBytes(f.sizeBytes)})</span>
                </li>
              ))}
            </ul>
          </dd>
        </dl>
      </Card>
      {full.req.status === "open" ? (
        <Link href={`/s/${full.req.code}?step=upload`} className={buttonClass("secondary", "min-h-12 w-full text-base")}>
          Submit a new version
        </Link>
      ) : (
        <p className="text-center text-sm text-muted">This submission is now closed.</p>
      )}
    </>
  );
}
