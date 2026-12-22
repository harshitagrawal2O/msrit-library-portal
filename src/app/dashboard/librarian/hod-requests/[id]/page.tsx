import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, Field, PageHeading, Select, Tag, Textarea, fmtBytes, fmtDateTime } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import { updateHodRequestAction } from "@/lib/accounts/actions/hod-requests";
import { HOD_REQUEST_STATUS_LABEL, HOD_REQUEST_STATUS_TONE, HOD_REQUEST_TYPE_LABEL } from "@/lib/accounts/labels";
import { isUuid } from "@/lib/accounts/result";
import { requireRole } from "@/lib/auth/guards";

export const metadata = { title: "HOD request" };

export default async function HodRequestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["librarian", "super_admin"]);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = await getDb();
  const [row] = await db
    .select({ r: schema.hodRequests, d: schema.departments, u: schema.users })
    .from(schema.hodRequests)
    .innerJoin(schema.departments, eq(schema.departments.id, schema.hodRequests.departmentId))
    .leftJoin(schema.users, eq(schema.users.id, schema.hodRequests.createdBy))
    .where(and(eq(schema.hodRequests.id, id), isNull(schema.hodRequests.deletedAt)))
    .limit(1);
  if (!row) notFound();
  const { r, d, u } = row;
  const ids = (Array.isArray(r.attachments) ? r.attachments : []).filter((x): x is string => typeof x === "string");
  const files = ids.length ? await db.select().from(schema.mediaFiles).where(inArray(schema.mediaFiles.id, ids)) : [];

  return (
    <>
      <PageHeading title={HOD_REQUEST_TYPE_LABEL[r.type]} lead={`From ${d.name} (${d.code}), ${fmtDateTime(r.createdAt)}${u ? `, sent by ${u.name}` : ""}`}>
        <Link href="/dashboard/librarian/hod-requests" className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
          Back to all requests
        </Link>
      </PageHeading>
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-bold text-ink">Message</h2>
            <Tag tone={HOD_REQUEST_STATUS_TONE[r.status]}>{HOD_REQUEST_STATUS_LABEL[r.status]}</Tag>
          </div>
          <p className="whitespace-pre-wrap break-words">{r.message}</p>
          <div>
            <h3 className="font-ui text-sm font-semibold text-ink">Attachments</h3>
            {files.length === 0 ? (
              <p className="mt-1 text-sm text-muted">None.</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {files.map((f) => (
                  <li key={f.id}>
                    <a className="break-all text-sky underline" href={`/files/hodreq/${f.id}`}>
                      {f.originalName}
                    </a>{" "}
                    <span className="text-sm text-muted">({fmtBytes(f.sizeBytes)})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <NoticeScope>
          <Card className="space-y-4">
            <h2 className="font-display text-xl font-bold text-ink">Your reply</h2>
            <ActionForm action={updateHodRequestAction} keepOnSuccess className="space-y-4">
              <input type="hidden" name="id" value={r.id} />
              <Field label="Status" htmlFor="status">
                <Select id="status" name="status" defaultValue={r.status}>
                  {Object.entries(HOD_REQUEST_STATUS_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Reply to the head of department" htmlFor="reply" hint="They are emailed when you save a change.">
                <Textarea id="reply" name="reply" defaultValue={r.reply ?? ""} maxLength={5000} rows={6} />
              </Field>
              <SubmitButton busy="Saving">Save and notify</SubmitButton>
            </ActionForm>
          </Card>
        </NoticeScope>
      </div>
    </>
  );
}
