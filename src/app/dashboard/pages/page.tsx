import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { ArrowDown, ArrowUp } from "lucide-react";
import { getDb, schema } from "@/db";
import { CreatePageForm } from "@/components/cms/create-page-form";
import { Alert, Button, Card, EmptyState, Input, PageHeading, Tag, fmtDateTime } from "@/components/ui";
import { requireRole } from "@/lib/auth/guards";
import {
  approvePageAction,
  deletePageAction,
  moveMenuAction,
  rejectPageAction,
  renamePageAction,
  restorePageAction,
  togglePageFlagAction,
} from "@/lib/cms/actions";
import { listPagesFor, type PageListEntry } from "@/lib/cms/pages";
import { isLibrarian } from "@/lib/permissions";

export const metadata = { title: "Website editor" };

export default async function PagesList({ searchParams }: { searchParams: Promise<{ notice?: string; tone?: string }> }) {
  const actor = await requireRole(["librarian", "super_admin", "hod"], { next: "/dashboard/pages" });
  const sp = await searchParams;
  const librarian = isLibrarian(actor);
  const db = await getDb();
  const [entries, trash, depts] = await Promise.all([
    listPagesFor(actor),
    listPagesFor(actor, { deleted: true }),
    db.select().from(schema.departments).where(and(isNull(schema.departments.deletedAt), eq(schema.departments.status, "active"))).orderBy(asc(schema.departments.name)),
  ]);
  const myDept = depts.find((d) => actor.departmentIds.includes(d.id));

  const siteSet = entries.filter((e) => !e.page.departmentId);
  const byDept = new Map<string, PageListEntry[]>();
  for (const e of entries.filter((e) => e.page.departmentId)) {
    const k = e.page.departmentId!;
    byDept.set(k, [...(byDept.get(k) ?? []), e]);
  }
  const pendingRequests = entries.filter((e) => e.page.pendingApproval);

  return (
    <div className="space-y-8">
      <PageHeading
        title={librarian ? "Website editor" : "Department pages"}
        lead={librarian ? "Create and edit the pages of the library website and of every department. Changes go live only when you publish." : `Create and edit the pages of ${myDept?.name ?? "your department"}. Changes go live only when you publish.`}
      >
        {librarian && (
          <>
            <Link href="/dashboard/media" className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
              Media library
            </Link>
            <Link href="/dashboard/site" className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
              Site settings
            </Link>
          </>
        )}
      </PageHeading>

      {sp.notice && <Alert tone={sp.tone === "error" ? "error" : "ok"}>{sp.notice}</Alert>}

      {librarian && pendingRequests.length > 0 && (
        <Card className="border-orange">
          <h2 className="font-display text-xl font-bold text-ink">Waiting for your approval</h2>
          <ul className="mt-3 divide-y divide-line">
            {pendingRequests.map((e) => (
              <li key={e.page.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-ink">{e.page.title}</p>
                  <p className="text-sm text-muted">{e.deptName}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/preview/${e.page.id}`} target="_blank" rel="noopener" className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-paper-2">
                    Look at the draft
                  </a>
                  <form action={approvePageAction}>
                    <input type="hidden" name="pageId" value={e.page.id} />
                    <Button type="submit">Approve and publish</Button>
                  </form>
                  <form action={rejectPageAction} className="flex items-center gap-2">
                    <input type="hidden" name="pageId" value={e.page.id} />
                    <label className="sr-only" htmlFor={`rj-${e.page.id}`}>
                      Reason for sending it back
                    </label>
                    <Input id={`rj-${e.page.id}`} name="reason" maxLength={300} placeholder="Reason (optional)" className="w-44" />
                    <Button type="submit" variant="secondary">
                      Send back
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">New page</h2>
        <CreatePageForm departments={depts.map((d) => ({ id: d.id, name: d.name }))} fixedDepartment={librarian ? undefined : myDept?.name ?? "Your department"} />
      </Card>

      {librarian && <PageGroup title="Main library site" entries={siteSet} hint="These appear in the menu bar in the order shown." />}
      {depts
        .filter((d) => byDept.has(d.id) || (!librarian && actor.departmentIds.includes(d.id)))
        .map((d) => (
          <PageGroup key={d.id} title={d.name} entries={byDept.get(d.id) ?? []} hint={`The home page of the department has the web address "home" and opens at /departments/${d.code.toLowerCase()}.`} />
        ))}
      {entries.length === 0 && <EmptyState title="No pages yet">Use the form above to create the first page.</EmptyState>}

      {trash.length > 0 && (
        <Card>
          <h2 className="font-display text-xl font-bold text-ink">Trash</h2>
          <p className="mt-1 text-sm text-muted">Deleted pages can be restored for 30 days.</p>
          <ul className="mt-3 divide-y divide-line">
            {trash.map((e) => (
              <li key={e.page.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <p>
                  <span className="font-semibold text-ink">{e.page.title}</span>
                  <span className="ml-2 text-sm text-muted">
                    {e.deptName ?? "Main site"}, deleted {fmtDateTime(e.page.deletedAt)}
                  </span>
                </p>
                <form action={restorePageAction}>
                  <input type="hidden" name="pageId" value={e.page.id} />
                  <Button type="submit" variant="secondary">
                    Restore
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function PageGroup({ title, entries, hint }: { title: string; entries: PageListEntry[]; hint?: string }) {
  return (
    <section aria-labelledby={`g-${title}`}>
      <h2 id={`g-${title}`} className="font-display text-xl font-bold text-ink">
        {title}
      </h2>
      {hint && <p className="mb-3 text-sm text-muted">{hint}</p>}
      {entries.length === 0 ? (
        <p className="rounded-[6px] border border-dashed border-line-strong bg-surface p-4 text-sm text-muted">No pages here yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-[6px] border border-line bg-surface">
          {entries.map((e, i) => (
            <PageRow key={e.page.id} e={e} first={i === 0} last={i === entries.length - 1} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PageRow({ e, first, last }: { e: PageListEntry; first: boolean; last: boolean }) {
  const p = e.page;
  const url = p.departmentId ? `/departments/${e.deptCode?.toLowerCase()}${p.slug === "home" ? "" : `/${p.slug}`}` : p.slug === "home" ? "/" : `/${p.slug}`;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex flex-wrap items-center gap-2">
          <Link href={`/dashboard/pages/${p.id}`} className="font-display text-lg font-bold text-ink hover:text-rose hover:underline">
            {p.title}
          </Link>
          {p.status === "published" ? <Tag tone={e.changed ? "warn" : "ok"}>{e.changed ? "Live, unpublished changes" : "Live"}</Tag> : <Tag>Not published</Tag>}
          {p.pendingApproval && <Tag tone="info">Waiting for approval</Tag>}
          {p.visibility === "hidden" && <Tag tone="bad">Hidden</Tag>}
          {!p.showInMenu && <Tag>Not in menu</Tag>}
        </p>
        <p className="text-sm text-muted">
          {url}
          {e.version ? `, published ${fmtDateTime(e.version.at)}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Link href={`/dashboard/pages/${p.id}`} className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-rose bg-rose px-4 text-sm font-semibold text-on-rose hover:bg-rose-2">
          Edit
        </Link>
        <form action={moveMenuAction}>
          <input type="hidden" name="pageId" value={p.id} />
          <input type="hidden" name="dir" value="up" />
          <button type="submit" disabled={first} aria-label={`Move ${p.title} up in the menu`} title="Move up in the menu" className="flex size-10 items-center justify-center rounded-[4px] border border-line-strong bg-surface text-ink hover:bg-paper-2 disabled:opacity-35">
            <ArrowUp aria-hidden className="size-4" />
          </button>
        </form>
        <form action={moveMenuAction}>
          <input type="hidden" name="pageId" value={p.id} />
          <input type="hidden" name="dir" value="down" />
          <button type="submit" disabled={last} aria-label={`Move ${p.title} down in the menu`} title="Move down in the menu" className="flex size-10 items-center justify-center rounded-[4px] border border-line-strong bg-surface text-ink hover:bg-paper-2 disabled:opacity-35">
            <ArrowDown aria-hidden className="size-4" />
          </button>
        </form>
        <details className="relative">
          <summary className="font-ui flex min-h-10 cursor-pointer list-none items-center rounded-[4px] border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-paper-2">More</summary>
          <div className="absolute right-0 z-10 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-3 rounded-[6px] border border-line-strong bg-surface p-3 shadow-lg">
            <form action={renamePageAction} className="space-y-1.5">
              <input type="hidden" name="pageId" value={p.id} />
              <label htmlFor={`rn-${p.id}`} className="font-ui block text-sm font-semibold text-ink">
                Rename
              </label>
              <div className="flex gap-2">
                <Input id={`rn-${p.id}`} name="title" defaultValue={p.title} maxLength={120} required />
                <Button type="submit" variant="secondary">
                  Save
                </Button>
              </div>
            </form>
            <form action={togglePageFlagAction}>
              <input type="hidden" name="pageId" value={p.id} />
              <input type="hidden" name="flag" value="menu" />
              <Button type="submit" variant="secondary" className="w-full">
                {p.showInMenu ? "Remove from the menu" : "Show in the menu"}
              </Button>
            </form>
            {p.slug !== "home" && (
              <form action={togglePageFlagAction}>
                <input type="hidden" name="pageId" value={p.id} />
                <input type="hidden" name="flag" value="hide" />
                <Button type="submit" variant="secondary" className="w-full">
                  {p.visibility === "public" ? "Hide the page (visitors see page not found)" : "Make the page visible again"}
                </Button>
              </form>
            )}
            {!(p.slug === "home" && !p.departmentId) && (
              <details className="border-t border-line pt-2">
                <summary className="font-ui cursor-pointer text-sm font-semibold text-[#a4262c]">Delete this page</summary>
                <form action={deletePageAction} className="mt-2 space-y-2">
                  <input type="hidden" name="pageId" value={p.id} />
                  <p className="text-sm text-muted">The page goes to the trash and leaves the website. You can restore it for 30 days.</p>
                  <Button type="submit" variant="danger">
                    Yes, move to the trash
                  </Button>
                </form>
              </details>
            )}
          </div>
        </details>
      </div>
    </li>
  );
}
