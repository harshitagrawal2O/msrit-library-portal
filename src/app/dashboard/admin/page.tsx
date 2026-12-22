import Link from "next/link";
import { and, count, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Card, PageHeading, Tag } from "@/components/ui";
import { LibrarianCards } from "@/components/accounts/home-cards";
import { NeedsAttention } from "@/components/accounts/attention";
import { KeyRotationBanner } from "@/components/accounts/key-banner";
import { StatCard } from "@/components/accounts/shared";
import { smtpStatus } from "@/lib/accounts/smtp";
import { librarianSummary } from "@/lib/accounts/summary";
import { requireRole } from "@/lib/auth/guards";

export const metadata = { title: "System administrator" };

export default async function AdminHome() {
  await requireRole(["super_admin"]);
  const db = await getDb();
  const [summary, librarians, hods, staff] = await Promise.all([
    librarianSummary(),
    db.select({ n: count() }).from(schema.users).where(and(eq(schema.users.role, "librarian"), eq(schema.users.status, "active"), isNull(schema.users.deletedAt))),
    db.select({ n: count() }).from(schema.users).where(and(eq(schema.users.role, "hod"), eq(schema.users.status, "active"), isNull(schema.users.deletedAt))),
    db.select({ n: count() }).from(schema.users).where(and(eq(schema.users.role, "staff"), eq(schema.users.status, "active"), isNull(schema.users.deletedAt))),
  ]);
  const smtp = smtpStatus();
  return (
    <>
      <PageHeading title="System administrator" lead="The librarian account, system settings and the health of the server." />
      <KeyRotationBanner />
      <NeedsAttention s={summary} emailConfigured={smtp.configured} />
      <h2 className="font-display mb-3 text-xl font-bold text-ink">People</h2>
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Librarian accounts" value={librarians[0].n} href="/dashboard/admin/librarian" hint={librarians[0].n ? "Signed in and active" : "None active yet. Create one."} tone={librarians[0].n ? undefined : "warn"} />
        <StatCard label="Heads of department" value={hods[0].n} href="/dashboard/librarian/hod-access" hint="Active logins" />
        <StatCard label="Staff logins" value={staff[0].n} hint="Active logins" />
        <Card>
          <p className="font-ui text-sm font-semibold text-muted">Email sending</p>
          <p className="mt-2">{smtp.configured ? <Tag tone="ok">Connected</Tag> : <Tag tone="warn">Not set up</Tag>}</p>
          <p className="mt-2 text-sm text-muted">{smtp.configured ? `Sending through ${smtp.host}.` : "Invites are shown on screen to copy. Ask college IT for SMTP details."}</p>
        </Card>
      </div>
      <h2 className="font-display mb-3 text-xl font-bold text-ink">Library at a glance</h2>
      <LibrarianCards s={summary} />
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/dashboard/admin/settings" className="text-sky underline">
          System settings
        </Link>
        <Link href="/dashboard/activity" className="text-sky underline">
          Activity log
        </Link>
      </div>
    </>
  );
}
