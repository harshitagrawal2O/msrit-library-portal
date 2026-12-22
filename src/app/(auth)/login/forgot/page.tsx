import Link from "next/link";
import { ForgotForm } from "@/components/auth-forms";
import { Card } from "@/components/ui";

export const metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <Card className="space-y-4 p-6">
      <h1 className="font-display text-xl font-bold text-ink">Reset your password</h1>
      <p className="text-sm text-muted">Enter the email of your account. We will send a link that works for one hour.</p>
      <ForgotForm />
      <p className="text-center text-sm">
        <Link href="/login" className="text-sky underline">
          Back to sign in
        </Link>
      </p>
    </Card>
  );
}
