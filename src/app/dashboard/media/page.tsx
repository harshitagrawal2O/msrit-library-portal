import Link from "next/link";
import { and, desc, eq, isNull, or, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { MediaLibraryUpload } from "@/components/cms/media-library-upload";
import { MediaThumb } from "@/components/cms/media-picker";
import { Alert, Button, Card, EmptyState, Field, Input, PageHeading, Tag, fmtBytes, fmtDate } from "@/components/ui";
import { requireRole } from "@/lib/auth/guards";
import { deleteMediaAction, updateMediaAction } from "@/lib/cms/actions";
import { mediaUsage } from "@/lib/cms/pages";
import { mediaUrl } from "@/lib/cms/render-ctx";
import { isLibrarian } from "@/lib/permissions";

export const metadata = { title: "Media library" };

export default async function MediaLibrary({ searchParams }: { searchParams: Promise<{ notice?: string; tone?: string }> }) {
  const actor = await requireRole(["librarian", "super_admin", "hod"], { next: "/dashboard/media" });
  const sp = await searchParams;
  const librarian = isLibrarian(actor);
  const db = await getDb();
  const scope = librarian
    ? undefined
    : actor.departmentIds.length
      ? or(isNull(schema.mediaFiles.departmentId), inArray(schema.mediaFiles.departmentId, actor.departmentIds))
      : isNull(schema.mediaFiles.departmentId);
  const rows = await db
    .select()
    .from(schema.mediaFiles)
    .where(and(eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt), scope))
    .orderBy(desc(schema.mediaFiles.createdAt))
    .limit(200);
  const usage = await mediaUsage(rows.map((r) => r.id));
  // Heads of department only see names and links for pages they can edit; drafts elsewhere stay private.
  const mine = (u: { departmentId?: string | null }) => librarian || (!!u.departmentId && actor.departmentIds.includes(u.departmentId));

  return (
    <div className="space-y-6">
      <PageHeading title="Media library" lead="Upload pictures, PDF documents and videos once, then use them on any page. Pictures are resized and compressed for you.">
        <Link href="/dashboard/pages" className="font-ui inline-flex min-h-10 items-center rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-paper-2">
          Website editor
        </Link>
      </PageHeading>
      {sp.notice && <Alert tone={sp.tone === "error" ? "error" : "ok"}>{sp.notice}</Alert>}
      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Upload a file</h2>
        <div className="max-w-xl">
          <MediaLibraryUpload />
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState title="No files yet">Upload a picture or document above.</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((m) => {
            const used = usage.get(m.id) ?? [];
            const own = librarian || (m.departmentId !== null && actor.departmentIds.includes(m.departmentId));
            const isImage = m.mimeType.startsWith("image/");
            return (
              <li key={m.id} className="flex flex-col rounded-[6px] border border-line bg-surface">
                <a href={mediaUrl(m.id)} target="_blank" rel="noopener" className="block border-b border-line">
                  <MediaThumb m={{ id: m.id, mime: m.mimeType, name: m.originalName }} className="aspect-[16/10] w-full rounded-t-[6px]" />
                  <span className="sr-only">Open {m.originalName} in a new tab</span>
                </a>
                <div className="flex-1 space-y-2 p-3">
                  <p className="font-ui truncate text-sm font-semibold text-ink" title={m.originalName}>
                    {m.originalName}
                  </p>
                  <p className="text-xs text-muted">
                    {m.mimeType.split("/")[1].toUpperCase()}, {fmtBytes(m.sizeBytes)}
                    {m.width && m.height ? `, ${m.width} x ${m.height}` : ""}, added {fmtDate(m.createdAt)}
                  </p>
                  <p className="flex flex-wrap gap-1.5 text-xs">
                    {m.departmentId ? <Tag tone="info">Department</Tag> : <Tag>Whole site</Tag>}
                    {used.length > 0 ? <Tag tone="ok">In use on {new Set(used.map((u) => u.title)).size}</Tag> : <Tag>Not used</Tag>}
                  </p>
                  {used.length > 0 && (
                    <p className="text-xs text-muted">
                      Used on:{" "}
                      {[...new Map(used.filter(mine).map((u) => [u.pageId + u.title, u])).values()].slice(0, 4).map((u, i) => (
                        <span key={u.pageId + u.where}>
                          {i > 0 && ", "}
                          {u.pageId ? (
                            <Link href={`/dashboard/pages/${u.pageId}`} className="text-rose underline">
                              {u.title}
                            </Link>
                          ) : (
                            u.title
                          )}
                          {u.where === "draft" ? " (draft)" : ""}
                        </span>
                      ))}
                      {used.some((u) => !mine(u)) && (used.some(mine) ? ", and other pages" : "other pages of the website")}
                    </p>
                  )}
                  {own && (
                    <form action={updateMediaAction} className="space-y-2 border-t border-line pt-2">
                      <input type="hidden" name="mediaId" value={m.id} />
                      <Field label="Name" htmlFor={`n-${m.id}`}>
                        <Input id={`n-${m.id}`} name="name" defaultValue={m.originalName} maxLength={200} />
                      </Field>
                      {isImage && (
                        <Field label="Description (alt text)" htmlFor={`a-${m.id}`}>
                          <Input id={`a-${m.id}`} name="alt" defaultValue={m.alt ?? ""} maxLength={300} />
                        </Field>
                      )}
                      <Button type="submit" variant="secondary" className="min-h-9">
                        Save
                      </Button>
                    </form>
                  )}
                </div>
                {own && (
                  <div className="border-t border-line p-3">
                    {used.length > 0 ? (
                      <p className="text-sm text-muted">This file is in use, so it cannot be deleted. Remove it from the pages first.</p>
                    ) : (
                      <form action={deleteMediaAction}>
                        <input type="hidden" name="mediaId" value={m.id} />
                        <Button type="submit" variant="danger" className="min-h-9">
                          Delete
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
