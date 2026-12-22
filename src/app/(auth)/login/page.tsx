import Link from "next/link";
import clsx from "clsx";
import { redirect } from "next/navigation";
import { LoginForm, StudentForm } from "@/components/auth-forms";
import { Alert, Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/session";
import { ROLE_HOME } from "@/lib/permissions";

export const metadata = { title: "Sign in" };

const TABS = [
  { id: "librarian", label: "Librarian" },
  { id: "hod", label: "HOD" },
  { id: "staff", label: "Staff" },
  { id: "student", label: "Student submission" },
] as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ as?: string; next?: string; reset?: string }> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(ROLE_HOME[user.role]);
  const tab = sp.as === "admin" ? "admin" : TABS.some((t) => t.id === sp.as) ? sp.as! : "librarian";
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : undefined;
  return (
    <Card className="p-0">
      <div role="tablist" aria-label="Sign in as" className="grid grid-cols-2 border-b border-line sm:grid-cols-4">
        {TABS.map((t) => (
          <Link
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            href={`/login?as=${t.id}${next ? `&next=${encodeURIComponent(next)}` : ""}`}
            className={clsx(
              "font-ui px-2 py-3 text-center text-xs font-semibold leading-tight",
              tab === t.id ? "border-b-2 border-rose bg-surface text-ink" : "bg-paper-2 text-muted hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
      <div className="space-y-4 p-6">
        <h1 className="font-display text-xl font-bold text-ink">
          {tab === "student" ? "Submit your work" : tab === "admin" ? "System administrator" : `${TABS.find((t) => t.id === tab)!.label} sign in`}
        </h1>
        {sp.reset && <Alert tone="ok">Your password was changed. Sign in with the new one.</Alert>}
        {tab === "student" ? <StudentForm /> : <LoginForm tab={tab} next={next} />}
        {tab !== "student" && (
          <p className="border-t border-line pt-3 text-center text-xs text-muted">
            Accounts are created by the role above you: the librarian creates HODs, HODs create staff.{" "}
            {tab !== "admin" && (
              <Link href="/login?as=admin" className="underline">
                System administrator
              </Link>
            )}
          </p>
        )}
      </div>
    </Card>
  );
}
