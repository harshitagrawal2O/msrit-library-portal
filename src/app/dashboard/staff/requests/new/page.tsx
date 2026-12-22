import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { PageHeading } from "@/components/ui";
import { RequestWizard } from "@/components/classroom/request-wizard";
import { getDb, schema } from "@/db";
import { assignedSubjectIds, requireRole } from "@/lib/auth/guards";
import { toIstInput } from "@/lib/classroom/config";
import { currentAcademicYear, getSetting } from "@/lib/settings";

export const metadata = { title: "New submission request" };
export const dynamic = "force-dynamic";

export default async function NewRequestPage() {
  const actor = await requireRole(["staff"]);
  const db = await getDb();
  const year = await currentAcademicYear();
  const ids = [...(await assignedSubjectIds(actor.id, year))];
  const subjects = ids.length
    ? await db
        .select({ id: schema.subjects.id, name: schema.subjects.name, code: schema.subjects.code, semester: schema.subjects.semester })
        .from(schema.subjects)
        .where(and(inArray(schema.subjects.id, ids), isNull(schema.subjects.deletedAt)))
        .orderBy(schema.subjects.code)
    : [];
  const earlier = await db
    .select({
      id: schema.submissionRequests.id,
      title: schema.submissionRequests.title,
      subjectId: schema.submissionRequests.subjectId,
      enrolled: sql<number>`(select count(*)::int from enrollments e where e.request_id = ${schema.submissionRequests.id})`,
    })
    .from(schema.submissionRequests)
    .where(and(eq(schema.submissionRequests.staffId, actor.id), isNull(schema.submissionRequests.deletedAt)))
    .orderBy(desc(schema.submissionRequests.createdAt))
    .limit(50);
  const [maxMb, maxFiles, allowedTypes] = await Promise.all([getSetting("upload.maxMb"), getSetting("upload.maxFiles"), getSetting("upload.allowedTypes")]);
  const due = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const dueLocal = toIstInput(due).slice(0, 11) + "17:00";
  return (
    <>
      <PageHeading title="New submission request" lead="Four short steps. You get a link and a QR code to share when you finish." />
      <div className="max-w-3xl">
        <RequestWizard subjects={subjects} earlier={earlier} defaults={{ maxMb, maxFiles, allowedTypes, due: dueLocal }} />
      </div>
    </>
  );
}
