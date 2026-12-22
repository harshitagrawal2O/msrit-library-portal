import { Alert, Card, Field, Input, PageHeading, Tag, fmtDateTime } from "@/components/ui";
import { ActionForm, NoticeScope, SubmitButton } from "@/components/accounts/action-form";
import { requireRole } from "@/lib/auth/guards";
import { getKeyStatus, type RotationState } from "@/lib/sathne/key";
import { replaceGroqKeyAction, testGroqKeyAction } from "@/lib/sathne/actions";

export const metadata = { title: "Sathne assistant key" };
export const dynamic = "force-dynamic";

const BADGE: Record<RotationState, { tone: "ok" | "warn" | "bad" | "neutral"; label: string }> = {
  none: { tone: "neutral", label: "NOT SET" },
  ok: { tone: "ok", label: "OK" },
  due: { tone: "warn", label: "DUE" },
  overdue: { tone: "bad", label: "OVERDUE" },
};

/** Chief librarian and super admin only (the librarian layout enforces it; checked again here). */
export default async function SathneKeyPage() {
  await requireRole(["librarian", "super_admin"]);
  const s = await getKeyStatus();
  const b = BADGE[s.state];
  return (
    <>
      <PageHeading title="Sathne assistant key" lead="Sathne, the website assistant, uses a Groq key. Replace it every week so a leaked key stops working quickly." />
      <NoticeScope>
        <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
          <div className="space-y-6">
            <Card className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">Status</h2>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-ui text-xs font-semibold text-muted">Rotation</dt>
                  <dd className="mt-1">
                    <Tag tone={b.tone}>{b.label}</Tag>
                  </dd>
                </div>
                <div>
                  <dt className="font-ui text-xs font-semibold text-muted">Key in use</dt>
                  <dd className="mt-1 text-ink">{s.source === "stored" ? `Saved in the portal, ends in ${s.last4}` : s.source === "env" ? "From the server setting GROQ_API_KEY (not rotated here)" : "None. Sathne answers from the website only."}</dd>
                </div>
                <div>
                  <dt className="font-ui text-xs font-semibold text-muted">Last replaced</dt>
                  <dd className="mt-1 text-ink">{s.setAt ? fmtDateTime(s.setAt) : "Never"}</dd>
                </div>
                <div>
                  <dt className="font-ui text-xs font-semibold text-muted">Replace every</dt>
                  <dd className="mt-1 text-ink">{s.rotationDays} days{s.dueOn ? `, next on ${fmtDateTime(s.dueOn)}` : ""}</dd>
                </div>
              </dl>
              {s.state === "due" && <Alert tone="warn">The key is due for replacement. Create a new key at console.groq.com, paste it below, then delete the old key there.</Alert>}
              {s.state === "overdue" && <Alert tone="error">The key is overdue for replacement. Replace it now.</Alert>}
              <ActionForm action={testGroqKeyAction} keepOnSuccess>
                <SubmitButton variant="secondary" busy="Testing">
                  Test key
                </SubmitButton>
                <p className="mt-2 text-sm text-muted">Makes one tiny request to Groq and shows pass or fail.</p>
              </ActionForm>
            </Card>

            <Card className="space-y-4">
              <h2 className="font-display text-xl font-bold text-ink">Replace the key</h2>
              <ActionForm action={replaceGroqKeyAction} className="space-y-4">
                <Field label="New Groq key" htmlFor="groqKey" hint="Starts with gsk_. It is tested, then stored encrypted. It is never shown again, not even to you.">
                  <Input id="groqKey" name="key" type="password" autoComplete="off" spellCheck={false} required maxLength={300} className="font-mono" />
                </Field>
                <SubmitButton busy="Testing and saving">Test and replace key</SubmitButton>
              </ActionForm>
            </Card>
          </div>
          <Card className="h-fit space-y-3 text-sm text-text">
            <h2 className="font-display text-lg font-bold text-ink">Weekly routine</h2>
            <ol className="list-decimal space-y-2 pl-5">
              <li>Sign in at console.groq.com and create a new API key.</li>
              <li>Paste it here and press Test and replace key.</li>
              <li>Delete the old key at console.groq.com.</li>
            </ol>
            <p className="text-muted">Status: OK under {s.rotationDays} days, DUE from day {s.rotationDays}, OVERDUE after day {s.rotationDays + 3}. A reminder is e-mailed to the chief librarian when the key is due.</p>
          </Card>
        </div>
      </NoticeScope>
    </>
  );
}
