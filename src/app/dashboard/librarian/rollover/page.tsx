import { and, count, eq, isNull, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Alert, Card, Field, Input, PageHeading } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import { rolloverAction } from "@/lib/accounts/actions/rollover";
import { requireRole } from "@/lib/auth/guards";
import { currentAcademicYear } from "@/lib/settings";

export const metadata = { title: "New academic year" };

export default async function RolloverPage() {
  await requireRole(["librarian", "super_admin"]);
  const current = await currentAcademicYear();
  const m = /^(\d{4})-(\d{2})$/.exec(current);
  const nextStart = m ? Number(m[1]) + 1 : new Date().getFullYear();
  const next = `${nextStart}-${String((nextStart + 1) % 100).padStart(2, "0")}`;
  const db = await getDb();
  const [[packs], [requests]] = await Promise.all([
    db
      .select({ n: count() })
      .from(schema.coursePacks)
      .where(and(eq(schema.coursePacks.archived, false), ne(schema.coursePacks.academicYear, next), isNull(schema.coursePacks.deletedAt))),
    db
      .select({ n: count() })
      .from(schema.submissionRequests)
      .where(and(eq(schema.submissionRequests.status, "open"), ne(schema.submissionRequests.academicYear, next), isNull(schema.submissionRequests.deletedAt))),
  ]);

  return (
    <>
      <PageHeading title="New academic year" lead={`The portal is now working in ${current}. Start the next year when the new semester begins.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">What will happen</h2>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>{packs.n}</strong> course pack(s) of earlier years become read-only archives. Staff can no longer add to them, and the public can still open them if they were public.
            </li>
            <li>
              <strong>{requests.n}</strong> submission request(s) still open from earlier years are closed. Students can no longer upload to them and the work moves to the submissions archive.
            </li>
            <li>
              The current academic year changes from {current} to the year you choose.
            </li>
            <li>Staff assignments are not copied. Each head of department assigns subjects again for the new year.</li>
          </ol>
          <p className="text-sm text-muted">Nothing is deleted. It is safe to run this again for the same year: anything already done stays as it is.</p>
        </Card>

        <NoticeScope>
          <Card className="space-y-4">
            <h2 className="font-display text-xl font-bold text-ink">Start the new year</h2>
            <Alert tone="warn">This cannot be undone from this page. Check the numbers on the left first.</Alert>
            <ActionForm action={rolloverAction} className="space-y-4">
              <Field label="New academic year" htmlFor="newYear" hint="Written like 2027-28.">
                <Input id="newYear" name="newYear" defaultValue={next} required pattern="\d{4}-\d{2}" autoComplete="off" />
              </Field>
              <Field label="Type START followed by the year to confirm" htmlFor="confirm" hint={`For ${next}, type: START ${next}`}>
                <Input id="confirm" name="confirm" required autoComplete="off" placeholder={`START ${next}`} />
              </Field>
              <SubmitButton variant="danger" busy="Working">
                Start the new academic year
              </SubmitButton>
            </ActionForm>
          </Card>
        </NoticeScope>
      </div>
    </>
  );
}
