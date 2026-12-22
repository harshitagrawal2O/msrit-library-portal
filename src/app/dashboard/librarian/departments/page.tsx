import Link from "next/link";
import { Card, EmptyState, Field, Input, PageHeading, Tag } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import { Disclosure } from "@/components/accounts/forms";
import { createDepartmentAction, renameDepartmentAction, setDepartmentStatusAction } from "@/lib/accounts/actions/departments";
import { listDepartments } from "@/lib/accounts/queries";
import { requireRole } from "@/lib/auth/guards";

export const metadata = { title: "Departments" };

export default async function DepartmentsPage() {
  await requireRole(["librarian", "super_admin"]);
  const departments = await listDepartments({ includeArchived: true });
  const active = departments.filter((d) => d.status === "active");
  const archived = departments.filter((d) => d.status === "archived");
  return (
    <>
      <PageHeading title="Departments" lead="Add a department, change its name, or archive it. Archiving hides it from the website menu but keeps its files, staff and history." />
      <NoticeScope>
        <Card className="mb-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">Add a department</h2>
          <p className="text-sm text-muted">One step does everything: the department, its page on the website, and the login for its head of department (they get an email to set a password).</p>
          <ActionForm action={createDepartmentAction} className="grid gap-4 md:grid-cols-2">
            <Field label="Department name" htmlFor="d-name" hint="For example: Civil Engineering">
              <Input id="d-name" name="name" required minLength={3} maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Short code (optional)" htmlFor="d-code" hint="Leave empty and it is chosen for you, for example CE.">
              <Input id="d-code" name="code" maxLength={10} autoComplete="off" className="uppercase" />
            </Field>
            <Field label="Head of department, name" htmlFor="d-hn" hint="Optional. You can also add this later.">
              <Input id="d-hn" name="hodName" maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Head of department, email" htmlFor="d-he">
              <Input id="d-he" name="hodEmail" type="email" maxLength={200} autoComplete="off" />
            </Field>
            <div className="md:col-span-2">
              <SubmitButton busy="Adding">Add department</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </NoticeScope>

      <DepartmentList title="All departments" items={[...active, ...archived]} empty="No departments yet. Add the first one above." />
    </>
  );
}

function DepartmentList({ title, items, empty }: { title: string; items: Awaited<ReturnType<typeof listDepartments>>; empty: string }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
      {items.length === 0 && empty && <EmptyState title={empty} />}
      {items.map((d) => (
        <NoticeScope key={d.id}>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-ink">{d.name}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Tag>{d.code}</Tag>
                  <Tag tone={d.status === "active" ? "ok" : "warn"}>{d.status === "active" ? "Active" : "Archived"}</Tag>
                  <span className="text-sm text-muted">Address name: {d.slug}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/dashboard/librarian/departments/${d.id}/resources`} className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                  Files
                </Link>
                <Link href={`/dashboard/librarian/departments/${d.id}/subjects`} className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                  Subjects
                </Link>
                <Link href={`/dashboard/librarian/departments/${d.id}/staff`} className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                  Staff
                </Link>
              </div>
            </div>
            <div className="grid gap-2 lg:grid-cols-2">
              <Disclosure summary="Rename">
                <ActionForm action={renameDepartmentAction} keepOnSuccess className="grid gap-3">
                  <input type="hidden" name="id" value={d.id} />
                  <Field label="Name" htmlFor={`n-${d.id}`}>
                    <Input id={`n-${d.id}`} name="name" defaultValue={d.name} required minLength={3} maxLength={120} />
                  </Field>
                  <Field label="Short code" htmlFor={`c-${d.id}`} hint="Changing the code also changes the web address of the department pages.">
                    <Input id={`c-${d.id}`} name="code" defaultValue={d.code} required minLength={2} maxLength={10} className="uppercase" />
                  </Field>
                  <div>
                    <SubmitButton busy="Saving">Save</SubmitButton>
                  </div>
                </ActionForm>
              </Disclosure>
              <div>
                {d.status === "active" ? (
                  <ActionForm action={setDepartmentStatusAction} confirm={`Archive ${d.name}? It will disappear from the public menu. Files and staff are kept.`}>
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="status" value="archived" />
                    <SubmitButton variant="secondary" busy="Archiving">
                      Archive department
                    </SubmitButton>
                  </ActionForm>
                ) : (
                  <ActionForm action={setDepartmentStatusAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="status" value="active" />
                    <SubmitButton variant="secondary" busy="Restoring">
                      Make active again
                    </SubmitButton>
                  </ActionForm>
                )}
              </div>
            </div>
          </Card>
        </NoticeScope>
      ))}
    </section>
  );
}
