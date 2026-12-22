import Link from "next/link";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, EmptyState, LinkButton, PageHeading } from "@/components/ui";
import { assignedSubjectIds, requireRole } from "@/lib/auth/guards";
import { listPackRows } from "@/lib/packs/queries";
import { currentAcademicYear } from "@/lib/settings";

export const metadata = { title: "Staff home" };

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-[6px] border border-line bg-surface p-4">
      <p className="font-display text-3xl font-bold text-ink">{value}</p>
      <p className="font-ui mt-1 text-sm font-semibold text-muted">{label}</p>
    </div>
  );
}

export default async function StaffHome() {
  const actor = await requireRole(["staff"]);
  const year = await currentAcademicYear();
  const ids = [...(await assignedSubjectIds(actor.id, year))];
  const packs = await listPackRows({ subjectIds: ids, year });
  const db = await getDb();
  const mine = packs.length
    ? (
        await db
          .select({ id: schema.coursePackItems.id })
          .from(schema.coursePackItems)
          .where(
            and(
              inArray(schema.coursePackItems.coursePackId, packs.map((p) => p.id)),
              eq(schema.coursePackItems.createdBy, actor.id),
              isNull(schema.coursePackItems.deletedAt),
            ),
          )
      ).length
    : 0;
  const files = packs.reduce((n, p) => n + p.itemCount, 0);
  const hidden = packs.reduce((n, p) => n + p.hiddenCount, 0);
  const withoutPack = ids.length - packs.length;

  return (
    <>
      <PageHeading title={`Welcome, ${actor.name}`} lead={`Your subjects and study material for ${year}.`}>
        <LinkButton href="/dashboard/staff/material">Add study material</LinkButton>
        <LinkButton href="/dashboard/staff/requests" variant="secondary">
          Submission requests
        </LinkButton>
      </PageHeading>

      {ids.length === 0 ? (
        <EmptyState title="No subjects assigned to you for this year">Your head of department assigns subjects to you. Once that is done, they appear here.</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat value={ids.length} label="Subjects this year" />
            <Stat value={files} label="Files in your course packs" />
            <Stat value={mine} label="Files you added" />
            <Stat value={hidden} label="Hidden from readers" />
          </div>
          {withoutPack > 0 && (
            <p className="mt-4 text-sm text-muted">
              {withoutPack === 1 ? "One of your subjects has" : `${withoutPack} of your subjects have`} no course pack yet.{" "}
              <Link href="/dashboard/staff/material" className="text-sky underline">
                Start {withoutPack === 1 ? "it" : "them"}
              </Link>
              .
            </p>
          )}
          <h2 className="font-display mb-3 mt-8 text-xl font-bold text-ink">Your subjects</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {packs.map((p) => (
              <li key={p.id}>
                <Card className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-ui truncate font-semibold text-ink">{p.title}</p>
                    <p className="text-sm text-muted">
                      {p.subjectCode} · {p.itemCount} {p.itemCount === 1 ? "file" : "files"}
                    </p>
                  </div>
                  <Link href={`/dashboard/staff/material/${p.id}`} className="font-ui shrink-0 text-sm font-semibold text-sky underline">
                    Open
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
