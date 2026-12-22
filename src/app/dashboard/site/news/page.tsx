import { and, desc, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SiteTabs } from "@/components/cms/site-tabs";
import { Alert, Button, Card, EmptyState, Field, Input, PageHeading, Tag, Textarea, fmtDate } from "@/components/ui";
import { ensure, requireRole } from "@/lib/auth/guards";
import { createNewsAction, deleteNewsAction, updateNewsAction } from "@/lib/cms/site-actions";
import { can } from "@/lib/permissions";

export const metadata = { title: "News and events" };

/** yyyy-mm-dd of a moment in India time, for <input type="date"> */
const ymd = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d) : "");

export default async function NewsManager({ searchParams }: { searchParams: Promise<{ notice?: string; tone?: string }> }) {
  const actor = await requireRole(["librarian", "super_admin"], { next: "/dashboard/site/news" });
  ensure(can.editSite(actor));
  const sp = await searchParams;
  const db = await getDb();
  const rows = await db.select().from(schema.newsItems).where(and(isNull(schema.newsItems.deletedAt))).orderBy(desc(schema.newsItems.eventDate));
  const now = Date.now();
  return (
    <div className="space-y-6">
      <PageHeading title="News and events" lead="Dated items shown on the home page. An item disappears by itself after its end date." />
      <SiteTabs current="news" />
      {sp.notice && <Alert tone={sp.tone === "error" ? "error" : "ok"}>{sp.notice}</Alert>}

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Add an item</h2>
        <NewsForm action={createNewsAction} submit="Add item" />
      </Card>

      {rows.length === 0 ? (
        <EmptyState title="No news yet">Add the first item above.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map((n) => {
            const expired = !!n.expiresAt && n.expiresAt.getTime() < now;
            return (
              <li key={n.id} className="rounded-[6px] border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-lg font-bold text-ink">{n.title}</p>
                    <p className="text-sm text-muted">
                      {fmtDate(n.eventDate)}
                      {n.expiresAt ? `, shown until ${fmtDate(n.expiresAt)}` : ", no end date"}
                    </p>
                  </div>
                  {expired ? <Tag tone="warn">Expired, hidden from the site</Tag> : <Tag tone="ok">Showing</Tag>}
                </div>
                <details className="mt-3">
                  <summary className="font-ui cursor-pointer text-sm font-semibold text-rose">Edit or remove</summary>
                  <div className="mt-3 space-y-3 border-t border-line pt-3">
                    <NewsForm action={updateNewsAction} submit="Save changes" item={n} />
                    <form action={deleteNewsAction}>
                      <input type="hidden" name="id" value={n.id} />
                      <Button type="submit" variant="danger">
                        Remove this item
                      </Button>
                    </form>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function NewsForm({ action, submit, item }: { action: (form: FormData) => Promise<void>; submit: string; item?: typeof schema.newsItems.$inferSelect }) {
  const k = item?.id ?? "new";
  return (
    <form action={action} className="grid gap-3 md:grid-cols-2">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="md:col-span-2">
        <Field label="Title" htmlFor={`t-${k}`}>
          <Input id={`t-${k}`} name="title" defaultValue={item?.title} required maxLength={200} />
        </Field>
      </div>
      <div className="md:col-span-2">
        <Field label="Details (optional)" htmlFor={`b-${k}`}>
          <Textarea id={`b-${k}`} name="body" defaultValue={item?.body ?? ""} maxLength={1000} rows={3} className="min-h-0" />
        </Field>
      </div>
      <Field label="Date of the item or event" htmlFor={`d-${k}`}>
        <Input id={`d-${k}`} name="eventDate" type="date" required defaultValue={ymd(item?.eventDate ?? new Date())} />
      </Field>
      <Field label="Show until (optional)" htmlFor={`e-${k}`} hint="The last day it appears on the site. Leave empty to keep it up.">
        <Input id={`e-${k}`} name="expires" type="date" defaultValue={ymd(item?.expiresAt ?? null)} />
      </Field>
      <div className="md:col-span-2">
        <Field label="Link (optional)" htmlFor={`h-${k}`} hint="A web address (https://...) or a page on this site (/about).">
          <Input id={`h-${k}`} name="href" defaultValue={item?.href ?? ""} maxLength={2000} inputMode="url" />
        </Field>
      </div>
      <div className="md:col-span-2">
        <Button type="submit">{submit}</Button>
      </div>
    </form>
  );
}
