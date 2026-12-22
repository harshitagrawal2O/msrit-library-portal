import { Alert, Card, PageHeading, Tag, TableWrap, fmtBytes, fmtDateTime } from "@/components/ui";
import { readBackupStatus, storageReport } from "@/lib/accounts/storage-report";
import { can } from "@/lib/permissions";
import { ensure, requireRole } from "@/lib/auth/guards";

export const metadata = { title: "Storage and backups" };

export default async function StoragePage() {
  const actor = await requireRole(["librarian", "super_admin"]);
  ensure(can.manageStorage(actor));
  const [report, backup] = await Promise.all([storageReport(), readBackupStatus()]);
  const { volume, level } = report;
  const barTone = level === "error" ? "bg-[#a4262c]" : level === "warn" ? "bg-orange" : "bg-ok";
  const totalFiles = report.kinds.reduce((a, k) => a + k.bytes, 0);

  const backupAge = backup.recorded && backup.lastRunAt ? Date.now() - backup.lastRunAt.getTime() : null;
  const backupStale = backupAge !== null && backupAge > 36 * 3600 * 1000;

  return (
    <>
      <PageHeading title="Storage and backups" lead="How full the library server disk is, where the space goes, and when the last backup ran." />

      {level === "error" && (
        <Alert tone="error" className="mb-4">
          The disk is {volume.usedPercent}% full (90% or more). Free some space or ask college IT to add disk now, or uploads may start to fail.
        </Alert>
      )}
      {level === "warn" && (
        <Alert tone="warn" className="mb-4">
          The disk is {volume.usedPercent}% full (80% or more). Plan to free space or add disk soon.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">Disk</h2>
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-display text-3xl font-bold text-ink">{volume.usedPercent}% used</p>
            <Tag tone={level === "ok" ? "ok" : level === "warn" ? "warn" : "bad"}>{level === "ok" ? "Healthy" : level === "warn" ? "Getting full" : "Almost full"}</Tag>
          </div>
          <div role="progressbar" aria-valuenow={volume.usedPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Disk used" className="relative h-4 overflow-hidden rounded-[3px] bg-paper-2">
            <div className={`h-full ${barTone}`} style={{ width: `${Math.min(100, volume.usedPercent)}%` }} />
            <span aria-hidden className="absolute inset-y-0 w-px bg-ink/40" style={{ left: "80%" }} />
            <span aria-hidden className="absolute inset-y-0 w-px bg-ink/60" style={{ left: "90%" }} />
          </div>
          <p className="text-xs text-muted">Marks at 80% (warning) and 90% (urgent).</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted">Free space</dt>
            <dd className="font-semibold text-ink">{fmtBytes(volume.freeBytes)}</dd>
            <dt className="text-muted">Total size</dt>
            <dd className="font-semibold text-ink">{fmtBytes(volume.totalBytes)}</dd>
            <dt className="text-muted">Library files</dt>
            <dd className="font-semibold text-ink">{fmtBytes(totalFiles)}</dd>
          </dl>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">Backups</h2>
          {!backup.recorded ? (
            <Alert tone="warn">No backup recorded yet. Once the nightly backup runs on the server it reports here. If this stays empty after the portal is live, ask college IT to check the backup job.</Alert>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-muted">Last backup</dt>
                <dd className="font-semibold text-ink">{backup.lastRunAt ? fmtDateTime(backup.lastRunAt) : "Unknown"}</dd>
                <dt className="text-muted">Result</dt>
                <dd>{backup.result === "ok" ? <Tag tone="ok">Succeeded</Tag> : backup.result === "failed" ? <Tag tone="bad">Failed</Tag> : <Tag tone="warn">Unknown</Tag>}</dd>
                <dt className="text-muted">Last restore test</dt>
                <dd className="font-semibold text-ink">{backup.lastRestoreTestAt ? fmtDateTime(backup.lastRestoreTestAt) : "Not recorded"}</dd>
              </dl>
              {backup.message && <p className="text-sm text-muted">{backup.message}</p>}
              {backup.result === "failed" && <Alert tone="error">The last backup failed. Tell college IT.</Alert>}
              {backupStale && backup.result !== "failed" && <Alert tone="warn">The last backup is more than a day and a half old. Ask college IT to check that the nightly backup is running.</Alert>}
            </>
          )}
          <p className="text-sm">
            How to restore from a backup: see <code className="rounded-[3px] bg-paper-2 px-1.5 py-0.5 text-sm">docs/RESTORE.md</code> in the portal files. A restore test is due once per semester.
          </p>
        </Card>
      </div>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">By kind of file</h2>
          <TableWrap>
            <thead>
              <tr>
                <th scope="col">Kind</th>
                <th scope="col" className="text-right">
                  Size
                </th>
              </tr>
            </thead>
            <tbody>
              {report.kinds.map((k) => (
                <tr key={k.label}>
                  <td>{k.label}</td>
                  <td className="text-right tabular-nums">{fmtBytes(k.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </div>
        <div className="min-w-0 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">By department</h2>
          <TableWrap>
            <thead>
              <tr>
                <th scope="col">Department</th>
                <th scope="col" className="text-right">
                  Files
                </th>
                <th scope="col" className="text-right">
                  Size
                </th>
              </tr>
            </thead>
            <tbody>
              {report.perDepartment.map((d) => (
                <tr key={d.id}>
                  <td>
                    {d.name} <span className="text-muted">({d.code})</span>
                    {d.status === "archived" && <span className="text-muted"> - archived</span>}
                  </td>
                  <td className="text-right tabular-nums">{d.files}</td>
                  <td className="text-right tabular-nums">{fmtBytes(d.bytes)}</td>
                </tr>
              ))}
              <tr>
                <td>Website (not tied to a department)</td>
                <td className="text-right">-</td>
                <td className="text-right tabular-nums">{fmtBytes(report.unassignedBytes)}</td>
              </tr>
            </tbody>
          </TableWrap>
          <p className="text-xs text-muted">Department sizes come from the records of files uploaded for or by each department.</p>
        </div>
      </section>
    </>
  );
}
