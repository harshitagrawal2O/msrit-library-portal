import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { Button, EmptyState, PageHeading, Tag, fmtDateTime } from "@/components/ui";
import { requireRole } from "@/lib/auth/guards";
import { setQuestionStatusAction } from "@/lib/ask-actions";

export const metadata = { title: "Reader questions" };

export default async function QuestionsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireRole(["librarian", "super_admin"], { next: "/dashboard/librarian/questions" });
  const sp = await searchParams;
  const show = sp.show === "all" ? "all" : sp.show === "answered" ? "answered" : "new";
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.askQuestions)
    .where(and(isNull(schema.askQuestions.deletedAt), show === "all" ? undefined : eq(schema.askQuestions.status, show)))
    .orderBy(desc(schema.askQuestions.createdAt))
    .limit(300);
  const tabs = [
    { id: "new", label: "Waiting for an answer" },
    { id: "answered", label: "Answered" },
    { id: "all", label: "All" },
  ] as const;
  return (
    <>
      <PageHeading title="Reader questions" lead="Questions sent through the Ask a librarian page. Reply by email to the reader, then mark the question answered." />
      <nav aria-label="Filter" className="mb-5 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <a
            key={t.id}
            href={`?show=${t.id}`}
            aria-current={show === t.id ? "page" : undefined}
            className={`font-ui inline-flex min-h-10 items-center rounded-[4px] border px-3 text-sm font-semibold ${show === t.id ? "border-rose bg-rose-soft text-ink" : "border-line text-muted hover:text-ink"}`}
          >
            {t.label}
          </a>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="No questions here">{show === "new" ? "Nothing is waiting for an answer." : "Nothing to show."}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-[6px] border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-bold text-ink">{r.category}</p>
                  <p className="text-sm text-muted">
                    {r.name} &middot;{" "}
                    <a className="text-sky underline" href={`mailto:${r.email}?subject=${encodeURIComponent(`Your question to the library: ${r.category}`)}`}>
                      {r.email}
                    </a>{" "}
                    &middot; {fmtDateTime(r.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!r.notified && <Tag tone="warn">Email to the library failed</Tag>}
                  {r.status === "answered" ? <Tag tone="ok">Answered {r.answeredAt ? fmtDateTime(r.answeredAt) : ""}</Tag> : <Tag tone="info">New</Tag>}
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-text">{r.question}</p>
              <form action={setQuestionStatusAction} className="mt-3">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="to" value={r.status === "answered" ? "new" : "answered"} />
                <Button type="submit" variant={r.status === "answered" ? "secondary" : "primary"}>
                  {r.status === "answered" ? "Reopen" : "Mark as answered"}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
