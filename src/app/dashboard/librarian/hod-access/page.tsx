import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, Field, Input, PageHeading, Tag, fmtDateTime } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import { Disclosure } from "@/components/accounts/forms";
import {
  giveHodAccessAction,
  moveHodAction,
  restoreHodAction,
  resendHodInviteAction,
  resetHodPasswordAction,
  revokeHodAction,
} from "@/lib/accounts/actions/hod-access";
import { listDepartments } from "@/lib/accounts/queries";
import { requireRole } from "@/lib/auth/guards";

export const metadata = { title: "HOD access" };

const STATUS = {
  none: { label: "No head of department", tone: "neutral" },
  invited: { label: "Invited, not set up yet", tone: "warn" },
  active: { label: "Active", tone: "ok" },
  disabled: { label: "Access revoked", tone: "bad" },
} as const;

export default async function HodAccessPage() {
  await requireRole(["librarian", "super_admin"]);
  const db = await getDb();
  const [departments, hods] = await Promise.all([
    listDepartments({ includeArchived: true }),
    db.select().from(schema.users).where(and(eq(schema.users.role, "hod"), isNull(schema.users.deletedAt))),
  ]);
  const hodByDept = new Map(hods.map((h) => [h.departmentId, h]));

  return (
    <>
      <PageHeading
        title="HOD access"
        lead="Each department has one head of department login. It belongs to the department, so when the head changes you move it to the new person and the pages, staff and files stay."
      />
      <div className="space-y-4">
        {departments.map((d) => {
          const hod = hodByDept.get(d.id);
          const state = !hod ? "none" : hod.status;
          const st = STATUS[state];
          const hidden = <input type="hidden" name="departmentId" value={d.id} />;
          return (
            <NoticeScope key={d.id}>
              <Card className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold text-ink">
                      {d.name} <span className="font-ui text-sm font-semibold text-muted">({d.code})</span>
                    </h2>
                    {d.status === "archived" && <p className="text-sm text-muted">This department is archived.</p>}
                    {hod && (
                      <p className="mt-1 break-all text-sm text-text">
                        {hod.name}, {hod.email}
                        {hod.lastLoginAt && <span className="text-muted"> - last sign in {fmtDateTime(hod.lastLoginAt)}</span>}
                      </p>
                    )}
                  </div>
                  <Tag tone={st.tone}>{st.label}</Tag>
                </div>

                {!hod && d.status === "active" && (
                  <>
                  <p className="text-sm text-muted">They get an email with a link to set a password (valid 72 hours).</p>
                  <ActionForm action={giveHodAccessAction} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
                    {hidden}
                    <Field label="Name of the head of department" htmlFor={`gn-${d.id}`}>
                      <Input id={`gn-${d.id}`} name="name" required maxLength={120} autoComplete="off" />
                    </Field>
                    <Field label="Email" htmlFor={`ge-${d.id}`}>
                      <Input id={`ge-${d.id}`} name="email" type="email" required maxLength={200} autoComplete="off" />
                    </Field>
                    <SubmitButton busy="Sending invite">Give access</SubmitButton>
                  </ActionForm>
                  </>
                )}

                {hod && (
                  <div className="flex flex-wrap gap-2">
                    {state === "invited" && (
                      <ActionForm action={resendHodInviteAction}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Sending">
                          Resend invite
                        </SubmitButton>
                      </ActionForm>
                    )}
                    {state === "active" && (
                      <ActionForm action={resetHodPasswordAction} confirm={`Send ${hod.name} a password reset link? They must choose a new password.`}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Sending">
                          Force password reset
                        </SubmitButton>
                      </ActionForm>
                    )}
                    {state === "disabled" ? (
                      <ActionForm action={restoreHodAction}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Restoring">
                          Restore access
                        </SubmitButton>
                      </ActionForm>
                    ) : (
                      <ActionForm action={revokeHodAction} confirm={`Revoke access for ${hod.name}? They are signed out at once. Staff and files of ${d.code} are not touched.`}>
                        {hidden}
                        <SubmitButton variant="secondary" busy="Revoking" className="text-[#a4262c]">
                          Revoke access
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                )}

                {hod && (
                  <Disclosure summary="Move this login to a different person">
                    <p className="mb-3 text-sm text-muted">
                      Use this when the head of department changes. {hod.name} loses access at once. The new person gets an invite and takes over the same department: pages, staff and files stay where they are.
                    </p>
                    <ActionForm action={moveHodAction} confirm={`Move the login of ${d.code} to a new person? ${hod.name} loses access at once.`} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
                      {hidden}
                      <Field label="New person's name" htmlFor={`mn-${d.id}`}>
                        <Input id={`mn-${d.id}`} name="name" required maxLength={120} autoComplete="off" />
                      </Field>
                      <Field label="New person's email" htmlFor={`me-${d.id}`}>
                        <Input id={`me-${d.id}`} name="email" type="email" required maxLength={200} autoComplete="off" />
                      </Field>
                      <SubmitButton busy="Moving">Move login</SubmitButton>
                    </ActionForm>
                  </Disclosure>
                )}
              </Card>
            </NoticeScope>
          );
        })}
      </div>
    </>
  );
}
