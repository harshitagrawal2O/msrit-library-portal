import Link from "next/link";
import { EmptyState, Tag, fmtDateTime } from "@/components/ui";
import type { RequestListItem } from "@/lib/classroom/queries";

export function StatusTag({ status, reason }: { status: "open" | "closed"; reason?: "manual" | "deadline" | null }) {
  return status === "open" ? <Tag tone="ok">Open</Tag> : <Tag tone="neutral">{reason === "deadline" ? "Closed at deadline" : "Closed"}</Tag>;
}

function Group({ title, items, base, showStaff }: { title: string; items: RequestListItem[]; base: string; showStaff: boolean }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={`g-${title}`} className="space-y-3">
      <h2 id={`g-${title}`} className="font-display text-lg font-bold text-ink">
        {title} <span className="font-ui text-sm font-semibold text-muted">({items.length})</span>
      </h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((r) => {
          const pct = r.enrolled ? Math.round((r.submitted / r.enrolled) * 100) : 0;
          return (
            <li key={r.id}>
              <Link href={`${base}/${r.id}`} className="block rounded-[6px] border border-line bg-surface p-4 hover:border-line-strong hover:bg-paper-2">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-display text-base font-bold text-ink">{r.title}</p>
                  <StatusTag status={r.status} reason={r.closedReason} />
                </div>
                <p className="mt-1 text-sm text-muted">
                  {r.subject.code} {r.subject.name}
                  {showStaff ? `, ${r.staffName}` : ""}
                  {showStaff ? `, ${r.dept.code}` : ""}
                </p>
                <p className="mt-2 text-sm">
                  Due {fmtDateTime(r.dueAt)}
                  {r.latePolicy === "accept_late" ? ", late uploads accepted" : ""}
                </p>
                <div className="mt-3">
                  <div className="flex justify-between text-sm">
                    <span>
                      <strong>{r.submitted}</strong> of {r.enrolled} submitted
                    </span>
                    {r.lateCount > 0 && <span className="text-muted">{r.lateCount} late</span>}
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-[2px] bg-paper-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Submitted">
                    <div className="h-full bg-ok" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <p className="font-ui mt-3 text-xs text-muted">Link code {r.code}</p>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function RequestList({ items, base, showStaff = false, emptyHint }: { items: RequestListItem[]; base: string; showStaff?: boolean; emptyHint?: React.ReactNode }) {
  if (!items.length) return <EmptyState title="No submission requests yet">{emptyHint}</EmptyState>;
  return (
    <div className="space-y-8">
      <Group title="Open" items={items.filter((i) => i.status === "open")} base={base} showStaff={showStaff} />
      <Group title="Closed" items={items.filter((i) => i.status === "closed")} base={base} showStaff={showStaff} />
    </div>
  );
}
