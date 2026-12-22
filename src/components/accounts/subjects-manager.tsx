import { Card, EmptyState, Field, Input, Select, Tag } from "@/components/ui";
import { createSubjectAction, deleteSubjectAction, updateSubjectAction } from "@/lib/accounts/actions/subjects";
import { listActiveSubjects, type DepartmentRow } from "@/lib/accounts/queries";
import { ActionForm, NoticeScope, SubmitButton } from "./action-form";
import { Disclosure } from "./forms";

const SEMS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Subject catalogue of one department: create, edit, soft delete. */
export async function SubjectsManager({ dept }: { dept: DepartmentRow }) {
  const subjects = await listActiveSubjects(dept.id);
  return (
    <NoticeScope className="space-y-8">
      <div className="space-y-8">
        <Card className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">Add a subject</h2>
          <ActionForm action={createSubjectAction} className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="departmentId" value={dept.id} />
            <Field label="Code" htmlFor="s-code" hint="For example 21CS32">
              <Input id="s-code" name="code" required maxLength={20} autoComplete="off" />
            </Field>
            <div className="lg:col-span-2">
              <Field label="Name" htmlFor="s-name">
                <Input id="s-name" name="name" required maxLength={160} autoComplete="off" />
              </Field>
            </div>
            <Field label="Semester" htmlFor="s-sem">
              <Select id="s-sem" name="semester" required defaultValue="">
                <option value="" disabled>
                  Choose
                </option>
                {SEMS.map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Scheme" htmlFor="s-scheme" hint="For example 2021">
              <Input id="s-scheme" name="scheme" required maxLength={20} autoComplete="off" />
            </Field>
            <div className="flex items-end">
              <SubmitButton busy="Adding">Add subject</SubmitButton>
            </div>
          </ActionForm>
        </Card>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-ink">Subjects of {dept.name}</h2>
        {subjects.length === 0 && <EmptyState title="No subjects yet">Add the subjects of your department. They are used when you assign teaching to staff and when the library makes course packs.</EmptyState>}
        {subjects.map((s) => (
          <NoticeScope key={s.id}>
            <Card className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-ink">
                    {s.code} <span className="font-normal">{s.name}</span>
                  </h3>
                  <div className="mt-1.5 flex gap-1.5">
                    <Tag>Semester {s.semester}</Tag>
                    <Tag>Scheme {s.scheme}</Tag>
                  </div>
                </div>
                <ActionForm action={deleteSubjectAction} bubble confirm={`Remove ${s.code} from the list? Course packs and files already made stay.`}>
                  <input type="hidden" name="id" value={s.id} />
                  <SubmitButton variant="ghost" busy="Removing" className="text-[#a4262c]">
                    Remove
                  </SubmitButton>
                </ActionForm>
              </div>
              <Disclosure summary="Edit this subject">
                <ActionForm action={updateSubjectAction} keepOnSuccess className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                  <input type="hidden" name="id" value={s.id} />
                  <Field label="Code" htmlFor={`c-${s.id}`}>
                    <Input id={`c-${s.id}`} name="code" defaultValue={s.code} required maxLength={20} />
                  </Field>
                  <div className="lg:col-span-2">
                    <Field label="Name" htmlFor={`n-${s.id}`}>
                      <Input id={`n-${s.id}`} name="name" defaultValue={s.name} required maxLength={160} />
                    </Field>
                  </div>
                  <Field label="Semester" htmlFor={`m-${s.id}`}>
                    <Select id={`m-${s.id}`} name="semester" defaultValue={s.semester}>
                      {SEMS.map((n) => (
                        <option key={n} value={n}>
                          Semester {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Scheme" htmlFor={`sc-${s.id}`}>
                    <Input id={`sc-${s.id}`} name="scheme" defaultValue={s.scheme} required maxLength={20} />
                  </Field>
                  <div className="flex items-end">
                    <SubmitButton busy="Saving">Save</SubmitButton>
                  </div>
                </ActionForm>
              </Disclosure>
            </Card>
          </NoticeScope>
        ))}
      </section>
      </div>
    </NoticeScope>
  );
}
