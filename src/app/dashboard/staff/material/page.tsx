import Link from "next/link";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, EmptyState, LinkButton, PageHeading, Tag } from "@/components/ui";
import { StaffCreatePackButton } from "@/components/packs/pack-forms";
import { VisibilityTag } from "@/components/packs/pack-views";
import { assignedSubjectIds, requireRole } from "@/lib/auth/guards";
import { listPackRows } from "@/lib/packs/queries";
import { currentAcademicYear } from "@/lib/settings";

export const metadata = { title: "Study material" };

export default async function StaffMaterial() {
  const actor = await requireRole(["staff"]);
  const year = await currentAcademicYear();
  const ids = [...(await assignedSubjectIds(actor.id, year))];
  const db = await getDb();
  const subjects = ids.length
    ? await db
        .select({
          id: schema.subjects.id,
          name: schema.subjects.name,
          code: schema.subjects.code,
          semester: schema.subjects.semester,
          dept: schema.departments.code,
        })
        .from(schema.subjects)
        .innerJoin(schema.departments, eq(schema.departments.id, schema.subjects.departmentId))
        .where(and(inArray(schema.subjects.id, ids), isNull(schema.subjects.deletedAt)))
        .orderBy(asc(schema.subjects.semester), asc(schema.subjects.name))
    : [];
  const packs = await listPackRows({ subjectIds: ids, year });
  const packBySubject = new Map(packs.map((p) => [p.subjectId, p]));

  return (
    <>
      <PageHeading title="Study material" lead={`Your subjects for ${year}. Open a subject to add notes, slides, assignments and question papers. They appear in that subject's course pack.`} />
      {subjects.length === 0 ? (
        <EmptyState title="No subjects assigned to you for this year">Your head of department assigns subjects to you. Once that is done, they appear here.</EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {subjects.map((s) => {
            const pack = packBySubject.get(s.id);
            return (
              <li key={s.id}>
                <Card className="flex h-full flex-col gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-ink">{s.name}</h2>
                    <p className="text-sm text-muted">
                      {s.code} · {s.dept} · Semester {s.semester}
                    </p>
                  </div>
                  {pack ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Tag tone="ok">{pack.itemCount} {pack.itemCount === 1 ? "file" : "files"}</Tag>
                        {pack.hiddenCount > 0 && <Tag tone="warn">{pack.hiddenCount} hidden</Tag>}
                        <VisibilityTag visibility={pack.visibility} />
                      </div>
                      <div className="mt-auto">
                        <LinkButton href={`/dashboard/staff/material/${pack.id}`} aria-label={`Open study material for ${s.name}`}>
                          Open and add material
                        </LinkButton>
                      </div>
                    </>
                  ) : (
                    <div className="mt-auto space-y-2">
                      <p className="text-sm text-muted">There is no course pack for this subject and year yet. Start one to add your material.</p>
                      <StaffCreatePackButton subjectId={s.id} subjectName={s.name} />
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6 text-sm text-muted">
        Need to collect student work instead? Use{" "}
        <Link href="/dashboard/staff/requests" className="text-sky underline">
          Submission requests
        </Link>
        .
      </p>
    </>
  );
}
