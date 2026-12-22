import { NewPasswordForm } from "@/components/auth-forms";
import { Alert, Card } from "@/components/ui";
import { peekAuthToken } from "@/lib/auth/tokens";
import { ROLE_LABEL } from "@/lib/permissions";

export const metadata = { title: "Set up your account" };

export default async function SetupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await peekAuthToken(token, "invite");
  return (
    <Card className="space-y-4 p-6">
      <h1 className="font-display text-xl font-bold text-ink">Set up your account</h1>
      {found ? (
        <>
          <p className="text-sm text-muted">
            Hello {found.user.name}. You were invited as <strong>{ROLE_LABEL[found.user.role]}</strong>. Choose a password to finish. This link works once.
          </p>
          <NewPasswordForm token={token} mode="setup" />
        </>
      ) : (
        <Alert tone="error">This invite link has expired (they last 72 hours) or was already used. Ask the person who invited you to send a new one.</Alert>
      )}
    </Card>
  );
}
