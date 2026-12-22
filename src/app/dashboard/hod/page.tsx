import Link from "next/link";
import { and, count, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, PageHeading } from "@/components/ui";
import { StatCard } from "@/components/accounts/shared";
import { requireHod } from "@/lib/accounts/page-guards";
import { staffForDepartment } from "@/lib/accounts/queries";

export const metadata = { title: "Department home" };

export default async function HodHome() {
  const { actor, dept } = await requireHod();
  const db = await getDb();
  const [staff, [subjects], [resources], [open]] = await Promise.all([
    staffForDepartment(dept.id),
    db.select({ n: count() }).from(schema.subjects).where(and(eq(schema.subjects.departmentId, dept.id), isNull(schema.subjects.deletedAt))),
    db.select({ n: count() }).from(schema.resources).where(and(eq(schema.resources.departmentId, dept.id), isNull(schema.resources.deletedAt))),
    db
      .select({ n: count() })
      .from(schema.hodRequests)
      .where(and(eq(schema.hodRequests.departmentId, dept.id), isNull(schema.hodRequests.deletedAt), eq(schema.hodRequests.status, "open"))),
  ]);
  const pendingStaff = staff.filter((s) => s.status === "invited").length;
  const shortcuts = [
    { href: "/dashboard/hod/resources", label: "Upload syllabus or question papers", text: "Choose who can open each file." },
    { href: "/dashboard/hod/staff", label: "Staff logins", text: "Add teachers and assign their subjects." },
    { href: "/dashboard/hod/subjects", label: "Subjects", text: "The subject list of your department." },
    { href: "/dashboard/hod/librarian-requests", label: "Ask the librarian", text: "Send a request and follow its status." },
    { href: "/dashboard/pages", label: "Department pages", text: "Edit the pages of your department." },
  ];
  return (
    <>
      <PageHeading title={dept.name} lead={`Welcome, ${actor.name}. This is the back office of your department.`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Staff logins" value={staff.length} href="/dashboard/hod/staff" hint={pendingStaff ? `${pendingStaff} not set up yet` : "All set up"} tone={pendingStaff ? "warn" : undefined} />
        <StatCard label="Subjects" value={subjects.n} href="/dashboard/hod/subjects" />
        <StatCard label="Files uploaded" value={resources.n} href="/dashboard/hod/resources" hint="Syllabus and copies" />
        <StatCard label="Requests to the librarian" value={open.n} href="/dashboard/hod/librarian-requests" hint="Still open" />
      </div>
      <h2 className="font-display mb-3 mt-10 text-xl font-bold text-ink">Quick links</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shortcuts.map((s) => (
          <Link key={s.href} href={s.href} className="block">
            <Card className="h-full hover:bg-paper-2">
              <p className="font-ui font-semibold text-ink">{s.label}</p>
              <p className="mt-1 text-sm text-muted">{s.text}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
