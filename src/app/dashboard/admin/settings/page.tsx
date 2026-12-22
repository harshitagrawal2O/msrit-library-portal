import { Alert, Card, Field, Input, PageHeading, Tag, Textarea } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import { saveSettingsAction } from "@/lib/accounts/actions/admin";
import { smtpStatus } from "@/lib/accounts/smtp";
import { requireRole } from "@/lib/auth/guards";
import { getSetting } from "@/lib/settings";
import { EXT_MIME } from "@/lib/storage";

export const metadata = { title: "System settings" };

const TYPE_CHOICES = Object.keys(EXT_MIME).filter((e) => e !== "jpeg");

export default async function SettingsPage() {
  await requireRole(["super_admin"]);
  const [usn, cidrs, retention, maxMb, maxFiles, types, approval, year] = await Promise.all([
    getSetting("usn.pattern"),
    getSetting("campus.cidrs"),
    getSetting("retention.submissionYears"),
    getSetting("upload.maxMb"),
    getSetting("upload.maxFiles"),
    getSetting("upload.allowedTypes"),
    getSetting("approval.hodPages"),
    getSetting("academic.currentYear"),
  ]);
  const smtp = smtpStatus();
  return (
    <>
      <PageHeading title="System settings" lead="Rules that apply to the whole portal. Every change is written to the activity log." />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <NoticeScope>
          <ActionForm action={saveSettingsAction} keepOnSuccess className="space-y-6">
            <Card className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">Students and years</h2>
              <Field label="USN pattern" htmlFor="usnPattern" hint="A pattern that every student USN must match. Default: ^1MS\d{2}[A-Z]{2}\d{3}$ (example 1MS23CI040). Change it only if the college changes its USN format.">
                <Input id="usnPattern" name="usnPattern" defaultValue={usn} required maxLength={200} className="font-mono" spellCheck={false} />
              </Field>
              <Field label="Current academic year" htmlFor="academicYear" hint="Written like 2026-27. To move to a new year and archive last year's course packs, use New academic year in the librarian menu instead.">
                <Input id="academicYear" name="academicYear" defaultValue={year} required pattern="\d{4}-\d{2}" className="max-w-40" />
              </Field>
              <Field label="Keep student submissions for (years)" htmlFor="retentionYears" hint="Submissions that were not added to a course pack are kept this long, then the librarian is warned before they are removed.">
                <Input id="retentionYears" name="retentionYears" type="number" min={1} max={10} defaultValue={retention} required className="max-w-32" />
              </Field>
            </Card>

            <Card className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">Campus network</h2>
              <Field label="Campus network ranges" htmlFor="campusCidrs" hint="One range per line, for example 10.20.0.0/16 or 192.168.4.0/24. Files marked Campus only open for these addresses. Leave empty and Campus only files open only for signed-in users.">
                <Textarea id="campusCidrs" name="campusCidrs" defaultValue={cidrs.join("\n")} rows={4} className="font-mono" spellCheck={false} />
              </Field>
            </Card>

            <Card className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">Uploads</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Largest file (MB)" htmlFor="maxMb">
                  <Input id="maxMb" name="maxMb" type="number" min={1} max={500} defaultValue={maxMb} required />
                </Field>
                <Field label="Most files per upload" htmlFor="maxFiles">
                  <Input id="maxFiles" name="maxFiles" type="number" min={1} max={20} defaultValue={maxFiles} required />
                </Field>
              </div>
              <fieldset>
                <legend className="font-ui mb-2 text-sm font-semibold text-ink">File types allowed</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {TYPE_CHOICES.map((t) => (
                    <label key={t} className="flex min-h-10 items-center gap-2 rounded-[4px] border border-line bg-surface px-3">
                      <input type="checkbox" name="allowedTypes" value={t} defaultChecked={types.includes(t)} className="size-4 accent-[var(--rose)]" />
                      <span className="font-ui text-sm font-semibold uppercase">{t}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </Card>

            <Card className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">Department pages</h2>
              <label className="flex items-start gap-3">
                <input type="checkbox" name="hodApproval" defaultChecked={approval} className="mt-1 size-5 accent-[var(--rose)]" />
                <span>
                  <span className="font-ui block text-sm font-semibold text-ink">Heads of department need the librarian&apos;s approval before page edits go live</span>
                  <span className="text-sm text-muted">When this is on, a department page edit waits for the librarian to approve it.</span>
                </span>
              </label>
            </Card>
            <SubmitButton busy="Saving">Save settings</SubmitButton>
          </ActionForm>
        </NoticeScope>

        <Card className="h-fit space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">Email sending</h2>
          <p>{smtp.configured ? <Tag tone="ok">Connected</Tag> : <Tag tone="warn">Not set up</Tag>}</p>
          {smtp.configured ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted">Server</dt>
              <dd className="break-all">{smtp.host}:{smtp.port}</dd>
              <dt className="text-muted">Sends as</dt>
              <dd className="break-all">{smtp.from ?? "default sender"}</dd>
              <dt className="text-muted">Login</dt>
              <dd className="break-all">{smtp.user ?? "none"}</dd>
            </dl>
          ) : (
            <Alert tone="warn">No mail server is set. Invitations and reset links are shown on screen so you can pass them on yourself.</Alert>
          )}
          <p className="text-sm text-muted">The mail server is set by college IT on the server (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM). It cannot be changed from this page, and the password is never shown.</p>
        </Card>
      </div>
    </>
  );
}
