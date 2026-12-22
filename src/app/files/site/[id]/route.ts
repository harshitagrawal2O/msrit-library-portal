import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fileResponse, resolveStored } from "@/lib/storage";

export const dynamic = "force-dynamic";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE = "public, max-age=3600, stale-while-revalidate=86400";
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/**
 * Public site media. A file is public when it is site media (kind "site"), or when a published page version refers to it.
 * Anything soft-deleted is a 404. Images and PDFs are shown inline, everything else downloads. Videos support Range requests.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!GUID.test(id)) return notFound();
  const db = await getDb();
  const [m] = await db
    .select()
    .from(schema.mediaFiles)
    .where(
      and(
        eq(schema.mediaFiles.id, id),
        isNull(schema.mediaFiles.deletedAt),
        // only the site media library is public; other kinds (resources, packs, submissions) are never served here,
        // even when a published page snapshot happens to contain their id
        eq(schema.mediaFiles.kind, "site"),
      ),
    )
    .limit(1);
  if (!m) return notFound();

  try {
    if (m.mimeType.startsWith("video/")) return await videoResponse(req, m.storedPath, m.mimeType);
    return await fileResponse({ storedPath: m.storedPath, mimeType: m.mimeType, downloadName: m.originalName, allowInline: true, cache: CACHE });
  } catch {
    return notFound();
  }
}

async function videoResponse(req: Request, storedPath: string, mime: string): Promise<Response> {
  const abs = resolveStored(storedPath);
  const size = (await stat(abs)).size;
  const base = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Cache-Control": CACHE,
  };
  const range = req.headers.get("range");
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (range && (!m || (!m[1] && !m[2]))) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
  if (m) {
    // (a bare "bytes=-" was rejected above)
    let start = m[1] ? Number(m[1]) : NaN;
    let end = m[2] ? Number(m[2]) : NaN;
    if (Number.isNaN(start)) {
      // suffix range: the last N bytes
      start = Math.max(0, size - end);
      end = size - 1;
    } else if (Number.isNaN(end) || end >= size) end = size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(abs, { start, end })) as unknown as ReadableStream;
    return new Response(body, { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  const body = Readable.toWeb(createReadStream(abs)) as unknown as ReadableStream;
  return new Response(body, { headers: { ...base, "Content-Length": String(size) } });
}
