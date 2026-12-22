import { notFound } from "next/navigation";
import { Button, Card, LinkButton } from "@/components/ui";
import { demoLoginAction } from "./actions";
import { demoEnabled } from "./enabled";

export const metadata = { title: "Demo sign-in" };
export const dynamic = "force-dynamic";

const ACCOUNTS = [
  { email: "librarian@demo.test", label: "Librarian", note: "Website editor, material, archive, accounts" },
  { email: "admin@demo.test", label: "Super admin", note: "Everything the librarian has, plus settings and backups" },
  { email: "hod.cse@demo.test", label: "HOD, Computer Science", note: "Own department pages and requests" },
  { email: "hod.ise@demo.test", label: "HOD, Information Science", note: "Own department pages and requests" },
  { email: "hod.aiml@demo.test", label: "HOD, AI and Machine Learning", note: "Own department pages and requests" },
  { email: "staff.asha@demo.test", label: "Staff, Asha", note: "Classroom requests for assigned subjects" },
  { email: "staff.mohan@demo.test", label: "Staff, Mohan", note: "Classroom requests for assigned subjects" },
  { email: "staff.divya@demo.test", label: "Staff, Divya", note: "Classroom requests for assigned subjects" },
];

export default function DemoPage() {
  if (!demoEnabled()) notFound();
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl text-ink">Demo sign-in</h1>
      <p className="mt-2 text-muted">Temporary page for trying the portal. Click a role to sign in as that demo user. Remove this page before real use.</p>
      <div className="mt-6 space-y-3">
        {ACCOUNTS.map((a) => (
          <Card key={a.email} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-ui font-semibold text-ink">{a.label}</p>
              <p className="text-sm text-muted">{a.note}</p>
              <p className="text-xs text-muted">{a.email}</p>
            </div>
            <form action={demoLoginAction}>
              <input type="hidden" name="email" value={a.email} />
              <Button type="submit">Sign in</Button>
            </form>
          </Card>
        ))}
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-ui font-semibold text-ink">Student</p>
            <p className="text-sm text-muted">No account. Students type their USN to see and upload their own work.</p>
          </div>
          <LinkButton href="/login?as=student" variant="secondary">Open student page</LinkButton>
        </Card>
      </div>
      <p className="mt-6 text-sm text-muted">Already signed in as someone else? Sign out first from the top right.</p>
    </main>
  );
}
