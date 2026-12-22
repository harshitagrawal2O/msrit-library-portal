import { fmtDateTime } from "@/components/ui";
import type { librarianSummary } from "@/lib/accounts/summary";
import { StatCard } from "./shared";

type Summary = Awaited<ReturnType<typeof librarianSummary>>;

/** The five summary cards shared by the librarian and super admin home pages. */
export function LibrarianCards({ s }: { s: Summary }) {
  const backupText = !s.backup.recorded ? "None yet" : s.backup.lastRunAt ? fmtDateTime(s.backup.lastRunAt) : "Unknown";
  const backupTone = !s.backup.recorded ? "warn" : s.backup.result === "failed" ? "bad" : undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <StatCard
        label="Requests waiting for you"
        value={s.pendingRequests}
        href="/dashboard/librarian/hod-requests?status=open"
        hint={s.inProgressRequests ? `${s.inProgressRequests} more in progress` : "From heads of department"}
        tone={s.pendingRequests ? "warn" : undefined}
      />
      <StatCard label="Departments" value={s.departments} href="/dashboard/librarian/departments" hint="Active on the website" />
      <StatCard
        label="Departments without a head"
        value={s.departmentsWithoutHod}
        href="/dashboard/librarian/hod-access"
        hint={s.hodsInvited ? `${s.hodsInvited} invited, not signed in yet` : s.departmentsWithoutHod ? "Give each department one login" : "Every department has a head"}
        tone={s.departmentsWithoutHod || s.hodsInvited ? "warn" : undefined}
      />
      <StatCard
        label="Disk used"
        value={`${s.disk.usedPercent}%`}
        href="/dashboard/librarian/storage"
        hint={s.disk.level === "ok" ? "Fine. A warning shows at 80%" : s.disk.level === "warn" ? "Getting full (80% or more)" : "Almost full (90% or more)"}
        tone={s.disk.level === "error" ? "bad" : s.disk.level === "warn" ? "warn" : undefined}
      />
      <StatCard label="Last backup" value={backupText} href="/dashboard/librarian/storage" hint={!s.backup.recorded ? "No backup recorded yet" : s.backup.result === "failed" ? "The last backup failed" : undefined} tone={backupTone} />
    </div>
  );
}
