import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, EmptyState, Field, Input, PageHeading, Select, Tag, Textarea, fmtBytes, fmtDateTime } from "@/components/ui";
import { PostForm } from "@/components/accounts/forms";
import { QueryNotice, firstParam } from "@/components/accounts/shared";
import { HOD_REQUEST_STATUS_LABEL, HOD_REQUEST_STATUS_TONE, HOD_REQUEST_TYPE_LABEL } from "@/lib/accounts/labels";
import { requireHod } from "@/lib/accounts/page-guards";
import { getSetting } from "@/lib/settings";

export const metadata = { title: "Requests to the librarian" };

export default async function HodLibrarianRequests({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { dept } = await requireHod();
  const sp = await searchParams;
  const db = await getDb();
  const [rows, maxMb, allowed] = await Promise.all([
    db
      .select()
      .from(schema.hodRequests)
      .where(and(eq(schema.hodRequests.departmentId, dept.id), isNull(schema.hodRequests.deletedAt)))
      .orderBy(desc(schema.hodRequests.createdAt)),
    getSetting("upload.maxMb"),
    getSetting("upload.allowedTypes"),
  ]);
  const ids = rows.flatMap((r) => (Array.isArray(r.attachments) ? r.attachments : [])).filter((x): x is string => typeof x === "string");
  const media = ids.length ? await db.select().from(schema.mediaFiles).where(inArray(schema.mediaFiles.id, ids)) : [];
  const mediaById = new Map(media.map((m) => [m.id, m]));

  return (
    <>
      <PageHeading title="Requests to the librarian" lead="Ask the library to add something to the website, buy books or publish a notice. You can follow the answer here and by email." />
      <QueryNotice tone={firstParam(sp.tone)} notice={firstParam(sp.notice)} />
      <Card className="mb-8 space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">New request</h2>
        <PostForm action="/files/hodreq/upload" submitLabel="Send request" busyLabel="Sending, please wait" className="grid gap-4">
          <input type="hidden" name="back" value="/dashboard/hod/librarian-requests" />
          <Field label="What is it about?" htmlFor="q-type">
            <Select id="q-type" name="type" required defaultValue="add_to_website">
              {Object.entries(HOD_REQUEST_TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Your message" htmlFor="q-msg" hint="Say what you need and by when.">
            <Textarea id="q-msg" name="message" required minLength={5} maxLength={5000} rows={5} />
          </Field>
          <Field label="Attachments (up to 3, optional)" htmlFor="q-files" hint={`Allowed: ${allowed.join(", ").toUpperCase()}. Up to ${maxMb} MB each.`}>
            <Input id="q-files" name="files" type="file" multiple accept={allowed.map((e) => `.${e}`).join(",")} />
          </Field>
        </PostForm>
      </Card>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-ink">Your requests</h2>
        {rows.length === 0 && <EmptyState title="No requests yet">Requests you send show here with their status.</EmptyState>}
        {rows.map((r) => {
          const files = (Array.isArray(r.attachments) ? r.attachments : []).map((id) => mediaById.get(id as string)).filter((m): m is NonNullable<typeof m> => !!m);
          return (
            <Card key={r.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-ink">{HOD_REQUEST_TYPE_LABEL[r.type]}</h3>
                  <p className="text-sm text-muted">Sent {fmtDateTime(r.createdAt)}</p>
                </div>
                <Tag tone={HOD_REQUEST_STATUS_TONE[r.status]}>{HOD_REQUEST_STATUS_LABEL[r.status]}</Tag>
              </div>
              <p className="whitespace-pre-wrap break-words">{r.message}</p>
              {files.length > 0 && (
                <ul className="space-y-0.5 text-sm">
                  {files.map((f) => (
                    <li key={f.id}>
                      <a className="break-all text-sky underline" href={`/files/hodreq/${f.id}`}>
                        {f.originalName}
                      </a>{" "}
                      <span className="text-muted">({fmtBytes(f.sizeBytes)})</span>
                    </li>
                  ))}
                </ul>
              )}
              {r.reply ? (
                <div className="rounded-[4px] border-l-4 border-sky bg-sky-soft px-4 py-3 text-sm">
                  <p className="font-ui font-semibold text-ink">Reply from the librarian</p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{r.reply}</p>
                </div>
              ) : (
                <p className="text-sm text-muted">No reply yet.</p>
              )}
            </Card>
          );
        })}
      </section>
    </>
  );
}
