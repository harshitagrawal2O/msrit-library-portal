import { ChangePasswordForm } from "@/components/auth-forms";
import { Alert, Card } from "@/components/ui";
import { requireActor } from "@/lib/auth/guards";

export const metadata = { title: "Change password" };

export default async function PasswordPage() {
  const actor = await requireActor({ allowPasswordChange: true, next: "/account/password" });
  return (
    <Card className="space-y-4 p-6">
      <h1 className="font-display text-xl font-bold text-ink">Change your password</h1>
      {actor.user.mustChangePassword && <Alert tone="warn">You must choose a new password before you continue.</Alert>}
      <ChangePasswordForm />
    </Card>
  );
}
