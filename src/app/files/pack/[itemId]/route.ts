import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getActor } from "@/lib/auth/guards";
import { safeName } from "@/lib/classroom/config";
import { isUuid, loadPack, viewerFacts } from "@/lib/packs/access";
import { sendStored } from "@/lib/packs/serve";
import { itemDecision } from "@/lib/packs/visibility";
import { metaFrom } from "@/lib/request-meta";

/**
 * Download or open one course pack file. Rules (PRD CP-1, permissions matrix):
 *   public pack   -> anyone
 *   campus pack   -> a signed-in user, or a visitor whose IP is inside the campus.cidrs setting
 *   hidden pack   -> signed-in librarian, HOD of the department, or staff assigned to the subject
 *   hidden item   -> only those same managers
 * Archived packs stay readable. ?download=1 forces a download. ?v=<media id> opens an older version (managers only).
 */
const text = (status: number, body: string) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

async function handle(req: Request, ctx: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await ctx.params;
  const notFound = () => text(404, "File not found.");
  if (!isUuid(itemId)) return notFound();

  const db = await getDb();
  const [row] = await db
    .select({ item: schema.coursePackItems, media: schema.mediaFiles })
    .from(schema.coursePackItems)
    .leftJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.coursePackItems.mediaFileId))
    .where(and(eq(schema.coursePackItems.id, itemId), isNull(schema.coursePackItems.deletedAt)))
    .limit(1);
  if (!row) return notFound();
  const rec = await loadPack(row.item.coursePackId);
  if (!rec) return notFound();

  const actor = await getActor();
  const meta = metaFrom(req.headers);
  const facts = await viewerFacts(actor, rec, meta.ip);
  const decision = itemDecision(rec.pack.visibility, row.item.visible, facts);
  if (decision === "hidden") return notFound();
  if (decision === "campus_denied") {
    return text(403, "This material is for the college network. Please sign in, or open it from a computer on the campus network.");
  }

  let media = row.media;
  const wanted = new URL(req.url).searchParams.get("v");
  if (wanted) {
    // older versions: managers only, and only files that really belong to this item
    if (!facts.privileged) return notFound();
    const previous = Array.isArray(row.item.previousFiles) ? (row.item.previousFiles as { mediaFileId: string }[]) : [];
    if (!isUuid(wanted) || !previous.some((p) => p.mediaFileId === wanted)) return notFound();
    [media] = await db.select().from(schema.mediaFiles).where(eq(schema.mediaFiles.id, wanted)).limit(1);
  }
  if (!media || media.deletedAt) return notFound();

  const forceDownload = new URL(req.url).searchParams.get("download") === "1";
  const shared = rec.pack.visibility === "public" && row.item.visible && !wanted;
  try {
    return await sendStored(req, {
      storedPath: media.storedPath,
      mimeType: media.mimeType,
      // student work shared without the USN must not leak it (or a name) through the original file name
      downloadName:
        row.item.source === "submission" && !row.item.showUsn
          ? `${safeName(row.item.title)}${media.storedPath.includes(".") ? `.${media.storedPath.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "")}` : ""}`
          : media.originalName,
      allowInline: !forceDownload,
      cache: shared ? "public, max-age=60" : "private, no-store",
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return text(404, "The file is missing from the server. Please tell the library.");
    throw e;
  }
}

export { handle as GET, handle as HEAD };
