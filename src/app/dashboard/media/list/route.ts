import { and, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActor } from "@/lib/auth/guards";
import type { MediaListItem } from "@/lib/cms/render-ctx";
import { isLibrarian } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/** JSON list for the media picker. A HOD sees site-wide files and their own department's files. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || actor.user.mustChangePassword) return Response.json({ items: [] }, { status: 401 });
  const librarian = isLibrarian(actor);
  if (!librarian && actor.role !== "hod") return Response.json({ items: [] }, { status: 403 });

  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const conds: SQL[] = [eq(schema.mediaFiles.kind, "site"), isNull(schema.mediaFiles.deletedAt)];
  if (type === "image") conds.push(ilike(schema.mediaFiles.mimeType, "image/%"));
  else if (type === "pdf") conds.push(eq(schema.mediaFiles.mimeType, "application/pdf"));
  else if (type === "video") conds.push(ilike(schema.mediaFiles.mimeType, "video/%"));
  else if (type === "file") conds.push(sql`${schema.mediaFiles.mimeType} not like 'image/%' and ${schema.mediaFiles.mimeType} not like 'video/%'`);
  if (q) conds.push(or(ilike(schema.mediaFiles.originalName, `%${q.replace(/[%_]/g, "")}%`), ilike(schema.mediaFiles.alt, `%${q.replace(/[%_]/g, "")}%`))!);
  if (!librarian) {
    conds.push(
      or(
        isNull(schema.mediaFiles.departmentId),
        sql`${schema.mediaFiles.departmentId} in (${sql.join(actor.departmentIds.map((d) => sql`${d}`), sql`, `)})`,
      )!,
    );
  }
  const db = await getDb();
  const rows = await db.select().from(schema.mediaFiles).where(and(...conds)).orderBy(desc(schema.mediaFiles.createdAt)).limit(80);
  const items: MediaListItem[] = rows.map((r) => ({
    id: r.id,
    name: r.originalName,
    mime: r.mimeType,
    width: r.width,
    height: r.height,
    alt: r.alt ?? "",
    size: r.sizeBytes,
    createdAt: r.createdAt.toISOString(),
    own: librarian || (r.departmentId !== null && actor.departmentIds.includes(r.departmentId)),
  }));
  return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
