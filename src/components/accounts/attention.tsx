import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import clsx from "clsx";
import type { librarianSummary } from "@/lib/accounts/summary";

type Summary = Awaited<ReturnType<typeof librarianSummary>>;
type Item = { text: string; href: string; action: string; level: "warn" | "bad" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "What needs you today": one line per thing to do, each with the button that does it. */
export function NeedsAttention({ s, emailConfigured }: { s: Summary; emailConfigured?: boolean }) {
  const items: Item[] = [];
  if (s.pendingRequests)
    items.push({ text: `${plural(s.pendingRequests, "request from a head of department is", "requests from heads of department are")} waiting for you`, href: "/dashboard/librarian/hod-requests?status=open", action: "Open requests", level: "warn" });
  if (s.departmentsWithoutHod)
    items.push({ text: `${plural(s.departmentsWithoutHod, "department has", "departments have")} no head of department login yet`, href: "/dashboard/librarian/hod-access", action: "Set up access", level: "warn" });
  if (s.hodsInvited)
    items.push({ text: `${plural(s.hodsInvited, "head of department was", "heads of department were")} invited but ${s.hodsInvited === 1 ? "has" : "have"} not signed in yet`, href: "/dashboard/librarian/hod-access", action: "See invites", level: "warn" });
  if (!s.backup.recorded) items.push({ text: "No backup has been recorded yet", href: "/dashboard/librarian/storage", action: "Check backups", level: "warn" });
  else if (s.backup.result === "failed") items.push({ text: "The last backup failed", href: "/dashboard/librarian/storage", action: "Check backups", level: "bad" });
  if (s.disk.level !== "ok") items.push({ text: `The disk is ${s.disk.usedPercent}% full`, href: "/dashboard/librarian/storage", action: "See storage", level: s.disk.level === "error" ? "bad" : "warn" });
  if (emailConfigured === false) items.push({ text: "Email is not set up, so invites are shown on screen instead of being sent", href: "/dashboard/admin/settings", action: "Open settings", level: "warn" });

  if (!items.length)
    return (
      <div className="mb-8 flex items-center gap-3 rounded-[6px] border border-ok bg-ok-soft px-4 py-3 text-sm text-ink" role="status">
        <CheckCircle2 aria-hidden className="size-5 shrink-0 text-ok" />
        Nothing needs your attention right now.
      </div>
    );
  return (
    <section aria-labelledby="attention" className="mb-8 rounded-[6px] border border-line bg-surface">
      <h2 id="attention" className="font-display border-b border-line px-4 py-3 text-lg font-bold text-ink">
        Needs your attention <span className="font-ui ml-1 text-sm font-semibold text-muted">({items.length})</span>
      </h2>
      <ul>
        {items.map((i) => (
          <li key={i.text} className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
            <AlertTriangle aria-hidden className={clsx("size-5 shrink-0", i.level === "bad" ? "text-[#a4262c]" : "text-orange")} />
            <p className="min-w-0 flex-1 text-sm text-text">{i.text}</p>
            <Link href={i.href} className="font-ui min-h-9 shrink-0 rounded-[4px] border border-line-strong bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-paper-2">
              {i.action}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
