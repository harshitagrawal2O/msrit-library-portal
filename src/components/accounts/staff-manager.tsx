import { and, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, EmptyState, Field, Input, Select, Tag, fmtDateTime } from "@/components/ui";
import {
  assignSubjectAction,
  createStaffAction,
  disableStaffAction,
  enableStaffAction,
  removeAssignmentAction,
  resendStaffInviteAction,
  resetStaffPasswordAction,
} from "@/lib/accounts/actions/staff";
import { academicYearChoices, listActiveSubjects, staffForDepartment, type DepartmentRow } from "@/lib/accounts/queries";
import { ActionForm, NoticeScope, SubmitButton } from "./action-form";

/** HOD-3 screen for one department, used by the HOD page and the librarian's per-department page. */
export async function StaffManager({ dept, isLibrarian }: { dept: DepartmentRow; isLibrarian: boolean }) {
  const db = await getDb();
  const [staff, subjects, years] = await Promise.all([staffForDepartment(dept.id, { includeDisabled: true }), listActiveSubjects(dept.id), academicYearChoices()]);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const userIds = staff.map((s) => s.id);
  const assignments =
    userIds.length && subjects.length
      ? await db
          .select()
          .from(schema.staffAssignments)
          .where(and(inArray(schema.staffAssignments.userId, userIds), inArray(schema.staffAssignments.subjectId, subjects.map((s) => s.id)), inArray(schema.staffAssignments.academicYear, years), isNull(schema.staffAssignments.deletedAt)))
      : [];
  const [currentYear, nextYear] = years;

  return (
    <div className="space-y-8">
      <NoticeScope>
        <Card className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">Add a staff login</h2>
          <p className="text-sm text-muted">
            The person gets an email with a link to choose a password (valid 72 hours).{" "}
            {isLibrarian ? "If the email already belongs to a staff member of another department, they are added to this department as well." : "If a colleague already has a login in another department, enter the same email and they will be added to yours."}
          </p>
          <ActionForm action={createStaffAction} className="grid gap-4 md:grid-cols-3">
            <input type="hidden" name="departmentId" value={dept.id} />
            <Field label="Name" htmlFor="st-name">
              <Input id="st-name" name="name" required maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Email" htmlFor="st-email">
              <Input id="st-email" name="email" type="email" required maxLength={200} autoComplete="off" />
            </Field>
            <div className="flex items-end">
              <SubmitButton busy="Creating">Create login and send invite</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </NoticeScope>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-ink">Staff of {dept.name}</h2>
        {staff.length === 0 && <EmptyState title="No staff yet">Add the first staff login above. After they set a password you can assign their subjects here.</EmptyState>}
        {staff.map((s) => {
          const mine = assignments.filter((a) => a.userId === s.id);
          const off = s.membershipDisabled || s.status === "disabled";
          const hidden = (
            <>
              <input type="hidden" name="departmentId" value={dept.id} />
              <input type="hidden" name="userId" value={s.id} />
            </>
          );
          return (
            <NoticeScope key={s.id}>
              <Card className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-ink">{s.name}</h3>
                    <p className="break-all text-sm text-muted">{s.email}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {off ? <Tag tone="bad">Switched off</Tag> : s.status === "invited" ? <Tag tone="warn">Invited, not set up yet</Tag> : <Tag tone="ok">Active</Tag>}
                      {s.lastLoginAt && <span className="text-xs text-muted">Last sign in {fmtDateTime(s.lastLoginAt)}</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!off && s.status === "invited" && (
                      <ActionForm action={resendStaffInviteAction}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Sending">
                          Resend invite
                        </SubmitButton>
                      </ActionForm>
                    )}
                    {!off && s.status === "active" && (
                      <ActionForm action={resetStaffPasswordAction} confirm={`Send ${s.name} a password reset link? They must choose a new password.`}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Sending">
                          Reset password
                        </SubmitButton>
                      </ActionForm>
                    )}
                    {off ? (
                      <ActionForm action={enableStaffAction}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Switching on">
                          Switch on
                        </SubmitButton>
                      </ActionForm>
                    ) : (
                      <ActionForm action={disableStaffAction} confirm={`Switch off ${s.name}? They will not be able to sign in to ${dept.code}.`}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Switching off" className="text-[#a4262c]">
                          Switch off
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="font-ui text-sm font-semibold text-ink">Subjects they teach</h4>
                  {mine.length === 0 ? (
                    <p className="mt-1 text-sm text-muted">No subjects assigned for {currentYear} or {nextYear}.</p>
                  ) : (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {mine.map((a) => {
                        const sub = subjectById.get(a.subjectId);
                        return (
                          <li key={a.id} className="flex items-center gap-1 rounded-[4px] border border-line bg-paper py-1 pl-3 pr-1 text-sm">
                            <span>
                              <strong>{sub?.code}</strong> {sub?.name} <span className="text-muted">({a.academicYear})</span>
                            </span>
                            <ActionForm action={removeAssignmentAction} confirm={`Take ${sub?.code} off ${s.name}?`}>
                              <input type="hidden" name="id" value={a.id} />
                              <button type="submit" aria-label={`Remove ${sub?.code} from ${s.name}`} className="font-ui min-h-8 rounded-[4px] px-2 text-sm font-semibold text-[#a4262c] hover:bg-paper-2">
                                Remove
                              </button>
                            </ActionForm>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {!off && (
                    subjects.length === 0 ? (
                      <p className="mt-2 text-sm text-muted">Add subjects to the department first (Subjects page).</p>
                    ) : (
                      <ActionForm action={assignSubjectAction} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                        {hidden}
                        <Field label="Assign a subject" htmlFor={`as-${s.id}`}>
                          <Select id={`as-${s.id}`} name="subjectId" required defaultValue="">
                            <option value="" disabled>
                              Choose a subject
                            </option>
                            {subjects.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.code} - {sub.name} (sem {sub.semester})
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Year" htmlFor={`ay-${s.id}`}>
                          <Select id={`ay-${s.id}`} name="academicYear" defaultValue={currentYear}>
                            {years.map((y) => (
                              <option key={y} value={y}>
                                {y}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <SubmitButton busy="Assigning">Assign</SubmitButton>
                      </ActionForm>
                    )
                  )}
                </div>
              </Card>
            </NoticeScope>
          );
        })}
      </section>
    </div>
  );
}
