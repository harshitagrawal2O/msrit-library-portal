import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, EmptyState, Field, Input, Select, Tag, fmtBytes, fmtDate } from "@/components/ui";
import { getSetting } from "@/lib/settings";
import { RESOURCE_TYPE_LABEL, VISIBILITY_LABEL, type DepartmentRow } from "@/lib/accounts/queries";
import { deleteResourceAction, updateResourceAction } from "@/lib/accounts/actions/resources";
import { ActionForm, NoticeScope, SubmitButton } from "./action-form";
import { Disclosure, PostForm } from "./forms";

const TYPES = Object.entries(RESOURCE_TYPE_LABEL);
const VIS = Object.entries(VISIBILITY_LABEL);

/** HOD-2 screen for one department, used by the HOD page and by the librarian's per-department page. */
export async function ResourcesManager({ dept, back }: { dept: DepartmentRow; back: string }) {
  const db = await getDb();
  const [rows, allowed, maxMb] = await Promise.all([
    db
      .select({ r: schema.resources, m: schema.mediaFiles })
      .from(schema.resources)
      .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.resources.mediaFileId))
      .where(and(eq(schema.resources.departmentId, dept.id), isNull(schema.resources.deletedAt)))
      .orderBy(desc(schema.resources.updatedAt)),
    getSetting("upload.allowedTypes"),
    getSetting("upload.maxMb"),
  ]);
  const prevIds = rows.flatMap(({ r }) => (Array.isArray(r.previousFiles) ? (r.previousFiles as { mediaFileId?: string }[]).map((p) => p.mediaFileId).filter((x): x is string => !!x) : []));
  const prevMedia = prevIds.length ? await db.select().from(schema.mediaFiles).where(inArray(schema.mediaFiles.id, prevIds)) : [];
  const prevById = new Map(prevMedia.map((m) => [m.id, m]));
  const accept = allowed.map((e) => `.${e}`).join(",");

  return (
    <NoticeScope>
    <div className="space-y-8">
      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Add a file</h2>
        <PostForm action="/files/resource/upload" submitLabel="Upload file" className="grid gap-4 md:grid-cols-2">
          <input type="hidden" name="departmentId" value={dept.id} />
          <input type="hidden" name="back" value={back} />
          <Field label="Title" htmlFor="r-title" hint="For example: Syllabus 2021 scheme, Semester 3">
            <Input id="r-title" name="title" required maxLength={160} />
          </Field>
          <Field label="What is it?" htmlFor="r-type">
            <Select id="r-type" name="type" required defaultValue="syllabus">
              {TYPES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Semester (optional)" htmlFor="r-sem">
            <Select id="r-sem" name="semester" defaultValue="">
              <option value="">Not specific to a semester</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  Semester {s}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Who can open it?" htmlFor="r-vis" hint="Campus only means people on the college network or signed in to the portal.">
            <Select id="r-vis" name="visibility" defaultValue="everyone">
              {VIS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <div className="md:col-span-2">
            <Field label="File" htmlFor="r-file" hint={`Allowed: ${allowed.join(", ").toUpperCase()}. Up to ${maxMb} MB.`}>
              <Input id="r-file" name="file" type="file" required accept={accept} className="file:mr-3 file:rounded-[4px] file:border-0 file:bg-paper-2 file:px-3 file:py-1.5" />
            </Field>
          </div>
        </PostForm>
      </Card>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-ink">Files of {dept.name}</h2>
        {rows.length === 0 && <EmptyState title="No files yet">Upload a syllabus or question paper above. It shows here, and on the department page when you add it there.</EmptyState>}
        {rows.map(({ r, m }) => {
          const previous = (Array.isArray(r.previousFiles) ? (r.previousFiles as { mediaFileId?: string; replacedAt?: string }[]) : []).filter((p) => p.mediaFileId);
          return (
            <NoticeScope key={r.id}>
              <Card className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-ink">{r.title}</h3>
                    <p className="mt-0.5 break-words text-sm text-muted">
                      {m.originalName} ({fmtBytes(m.sizeBytes)}) - updated {fmtDate(r.updatedAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Tag>{RESOURCE_TYPE_LABEL[r.type]}</Tag>
                      {r.semester && <Tag>Semester {r.semester}</Tag>}
                      <Tag tone={r.visibility === "everyone" ? "ok" : r.visibility === "campus" ? "info" : "warn"}>{VISIBILITY_LABEL[r.visibility]}</Tag>
                    </div>
                  </div>
                  <a href={`/files/resource/${r.id}`} className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
                    Open file
                  </a>
                </div>
                <div className="grid gap-2 lg:grid-cols-2">
                  <Disclosure summary="Edit details">
                    <ActionForm action={updateResourceAction} keepOnSuccess className="grid gap-3">
                      <input type="hidden" name="id" value={r.id} />
                      <Field label="Title" htmlFor={`t-${r.id}`}>
                        <Input id={`t-${r.id}`} name="title" defaultValue={r.title} required maxLength={160} />
                      </Field>
                      <Field label="What is it?" htmlFor={`ty-${r.id}`}>
                        <Select id={`ty-${r.id}`} name="type" defaultValue={r.type}>
                          {TYPES.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Semester" htmlFor={`s-${r.id}`}>
                        <SemesterSelectWithId id={`s-${r.id}`} value={r.semester} />
                      </Field>
                      <Field label="Who can open it?" htmlFor={`v-${r.id}`}>
                        <Select id={`v-${r.id}`} name="visibility" defaultValue={r.visibility}>
                          {VIS.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <div>
                        <SubmitButton busy="Saving">Save details</SubmitButton>
                      </div>
                    </ActionForm>
                  </Disclosure>
                  <Disclosure summary="Replace the file">
                    <p className="mb-3 text-sm text-muted">The new file takes over the same title and settings. The old file is kept as an earlier version.</p>
                    <PostForm action="/files/resource/upload" submitLabel="Replace file" className="grid gap-3">
                      <input type="hidden" name="resourceId" value={r.id} />
                      <input type="hidden" name="back" value={back} />
                      <Field label="New file" htmlFor={`f-${r.id}`} hint={`Up to ${maxMb} MB.`}>
                        <Input id={`f-${r.id}`} name="file" type="file" required accept={accept} />
                      </Field>
                    </PostForm>
                  </Disclosure>
                </div>
                {previous.length > 0 && (
                  <div className="text-sm">
                    <p className="font-ui font-semibold text-ink">Earlier versions</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {previous.map((p) => (
                        <li key={p.mediaFileId}>
                          <a className="text-sky underline" href={`/files/resource/${r.id}?v=${p.mediaFileId}`}>
                            {prevById.get(p.mediaFileId!)?.originalName ?? "Earlier file"}
                          </a>{" "}
                          <span className="text-muted">replaced {fmtDate(p.replacedAt)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <ActionForm action={deleteResourceAction} bubble confirm={`Remove "${r.title}" from the list? The file stays on the server.`}>
                  <input type="hidden" name="id" value={r.id} />
                  <SubmitButton variant="ghost" busy="Removing" className="text-[#a4262c]">
                    Remove from list
                  </SubmitButton>
                </ActionForm>
              </Card>
            </NoticeScope>
          );
        })}
      </section>
    </div>
    </NoticeScope>
  );
}

function SemesterSelectWithId({ id, value }: { id: string; value: number | null }) {
  return (
    <Select id={id} name="semester" defaultValue={value ?? ""}>
      <option value="">Not specific to a semester</option>
      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
        <option key={s} value={s}>
          Semester {s}
        </option>
      ))}
    </Select>
  );
}
