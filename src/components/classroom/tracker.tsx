import { EmptyState, TableWrap, Tag, fmtBytes, fmtDateTime } from "@/components/ui";
import { deviceLabel } from "@/lib/classroom/config";
import type { TrackerRow } from "@/lib/classroom/queries";
import { RemoveUsnButton } from "./request-controls";

const statusTag = (s: TrackerRow["status"]) =>
  s === "pending" ? <Tag tone="neutral">Not submitted</Tag> : s === "late" ? <Tag tone="warn">Late</Tag> : <Tag tone="ok">Submitted</Tag>;

export function Tracker({ rows, requestId, canEdit, total }: { rows: TrackerRow[]; requestId: string; canEdit: boolean; total: number }) {
  if (!rows.length) {
    return <EmptyState title={total ? "No USN matches your search" : "No USNs yet"}>{total ? "Clear the search or the status filter to see everyone." : undefined}</EmptyState>;
  }
  return (
    <TableWrap>
      <caption className="sr-only">Every enrolled USN with its status and uploads</caption>
      <thead>
        <tr>
          <th scope="col">USN</th>
          <th scope="col">Status</th>
          <th scope="col">Latest files</th>
          <th scope="col">Versions</th>
          <th scope="col">Received</th>
          {canEdit && <th scope="col">List</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const latest = r.versions[0];
          return (
            <tr key={r.usn} className="align-top">
              <td className="font-mono text-xs font-semibold text-ink">
                {r.usn}
                {!r.enrolled && <span className="mt-1 block font-ui text-[11px] font-normal text-muted">Removed from list</span>}
              </td>
              <td>{statusTag(r.status)}</td>
              <td>
                {latest ? (
                  <ul className="space-y-1">
                    {latest.files.map((f) => (
                      <li key={f.mediaId}>
                        <a className="break-all text-sky underline" href={`/files/submission/${f.mediaId}`} title={`Original name: ${f.originalName}`}>
                          {f.downloadName}
                        </a>{" "}
                        <span className="text-xs text-muted">{fmtBytes(f.sizeBytes)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-muted">None</span>
                )}
              </td>
              <td>
                {r.versions.length === 0 ? (
                  <span className="text-muted">0</span>
                ) : (
                  <details>
                    <summary className="font-ui min-h-8 cursor-pointer text-sm font-semibold text-ink">{r.versions.length}</summary>
                    <ol className="mt-2 space-y-3 text-xs">
                      {r.versions.map((v) => (
                        <li key={v.submissionId} className="rounded-[4px] bg-paper-2 p-2">
                          <p className="font-semibold">
                            Version {v.version} {v.isLate && <Tag tone="warn">Late</Tag>}
                          </p>
                          <p className="text-muted">
                            {fmtDateTime(v.receivedAt)}. {deviceLabel(v.device)}
                            {v.ip ? `, ${v.ip}` : ""}. Receipt {v.receiptCode}
                          </p>
                          <ul className="mt-1 space-y-0.5">
                            {v.files.map((f) => (
                              <li key={f.mediaId}>
                                <a className="break-all text-sky underline" href={`/files/submission/${f.mediaId}`}>
                                  {f.downloadName}
                                </a>{" "}
                                <span className="text-muted">({f.originalName}, {fmtBytes(f.sizeBytes)})</span>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </td>
              <td className="whitespace-nowrap text-xs">{latest ? fmtDateTime(latest.receivedAt) : ""}</td>
              {canEdit && <td>{r.enrolled && <RemoveUsnButton id={requestId} usn={r.usn} hasSubmissions={r.versions.length > 0} />}</td>}
            </tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}
