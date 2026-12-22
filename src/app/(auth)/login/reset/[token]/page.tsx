import Link from "next/link";
import { NewPasswordForm } from "@/components/auth-forms";
import { Alert, Card } from "@/components/ui";
import { peekAuthToken } from "@/lib/auth/tokens";

export const metadata = { title: "Choose a new password" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await peekAuthToken(token, "reset");
  return (
    <Card className="space-y-4 p-6">
      <h1 className="font-display text-xl font-bold text-ink">Choose a new password</h1>
      {found ? (
        <NewPasswordForm token={token} mode="reset" />
      ) : (
        <>
          <Alert tone="error">This link has expired or was already used.</Alert>
          <Link href="/login/forgot" className="text-sky underline">
            Ask for a new reset link
          </Link>
        </>
      )}
    </Card>
  );
}
