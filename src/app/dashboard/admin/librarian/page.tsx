import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, EmptyState, Field, Input, PageHeading, Tag, fmtDateTime } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import {
  createLibrarianAction,
  disableLibrarianAction,
  enableLibrarianAction,
  resendLibrarianInviteAction,
  resetLibrarianAction,
} from "@/lib/accounts/actions/admin";
import { requireRole } from "@/lib/auth/guards";

export const metadata = { title: "Librarian account" };

export default async function LibrarianAccounts() {
  await requireRole(["super_admin"]);
  const db = await getDb();
  const librarians = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.role, "librarian"), isNull(schema.users.deletedAt)))
    .orderBy(asc(schema.users.createdAt));
  return (
    <>
      <PageHeading title="Librarian account" lead="The librarian runs the website and gives out head of department access. Create the login here, then the librarian sets their own password from the invite." />
      <NoticeScope>
        <Card className="mb-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">Create a librarian login</h2>
          <ActionForm action={createLibrarianAction} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
            <Field label="Name" htmlFor="l-name">
              <Input id="l-name" name="name" required maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Email" htmlFor="l-email" hint="An invite link is sent here (valid 72 hours).">
              <Input id="l-email" name="email" type="email" required maxLength={200} autoComplete="off" />
            </Field>
            <SubmitButton busy="Sending invite">Create and send invite</SubmitButton>
          </ActionForm>
        </Card>
      </NoticeScope>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-ink">Librarian logins</h2>
        {librarians.length === 0 && <EmptyState title="No librarian login yet">Create one above.</EmptyState>}
        {librarians.map((u) => {
          const hidden = <input type="hidden" name="id" value={u.id} />;
          return (
            <NoticeScope key={u.id}>
              <Card className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-ink">{u.name}</h3>
                    <p className="break-all text-sm text-muted">{u.email}</p>
                    {u.lastLoginAt && <p className="mt-1 text-xs text-muted">Last sign in {fmtDateTime(u.lastLoginAt)}</p>}
                  </div>
                  {u.status === "active" ? <Tag tone="ok">Active</Tag> : u.status === "invited" ? <Tag tone="warn">Invited, not set up yet</Tag> : <Tag tone="bad">Switched off</Tag>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {u.status === "invited" && (
                    <ActionForm action={resendLibrarianInviteAction}>
                      {hidden}
                      <SubmitButton variant="secondary" busy="Sending">
                        Resend invite
                      </SubmitButton>
                    </ActionForm>
                  )}
                  {u.status === "active" && (
                    <ActionForm action={resetLibrarianAction} confirm={`Send ${u.name} a password reset link? They must choose a new password.`}>
                      {hidden}
                      <SubmitButton variant="secondary" busy="Sending">
                        Force password reset
                      </SubmitButton>
                    </ActionForm>
                  )}
                  {u.status === "disabled" ? (
                    <ActionForm action={enableLibrarianAction}>
                      {hidden}
                      <SubmitButton variant="secondary" busy="Switching on">
                        Switch on
                      </SubmitButton>
                    </ActionForm>
                  ) : (
                    <ActionForm action={disableLibrarianAction} confirm={`Switch off ${u.name}? They are signed out at once.`}>
                      {hidden}
                      <SubmitButton variant="secondary" busy="Switching off" className="text-[#a4262c]">
                        Switch off
                      </SubmitButton>
                    </ActionForm>
                  )}
                </div>
              </Card>
            </NoticeScope>
          );
        })}
      </section>
    </>
  );
}
