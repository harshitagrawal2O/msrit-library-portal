import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { authorizeRequestView } from "@/lib/classroom/access";
import { submissionDownloadName } from "@/lib/classroom/config";
import { fileResponse } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * One stored file by its media id: a student submission file or a question file. The stored path never leaves the server.
 * Allowed: staff owner, HOD of the department (read-only), librarian once the request is closed.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();

  const [sub] = await db
    .select({
      requestId: schema.submissions.requestId,
      usn: schema.submissions.usn,
      version: schema.submissions.version,
      order: schema.submissionFiles.order,
      storedPath: schema.mediaFiles.storedPath,
      mimeType: schema.mediaFiles.mimeType,
    })
    .from(schema.submissionFiles)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.submissionFiles.mediaFileId))
    .innerJoin(schema.submissions, eq(schema.submissions.id, schema.submissionFiles.submissionId))
    .where(and(eq(schema.mediaFiles.id, id), isNull(schema.mediaFiles.deletedAt), isNull(schema.submissions.deletedAt)))
    .limit(1);
  if (sub) {
    const a = await authorizeRequestView(sub.requestId);
    if (a instanceof Response) return a;
    return fileResponse({
      storedPath: sub.storedPath,
      mimeType: sub.mimeType,
      downloadName: submissionDownloadName({ usn: sub.usn, code: a.full.req.code, version: sub.version, order: sub.order, storedPath: sub.storedPath }),
    }).catch(() => new Response("This file is missing on the server. Tell the library.", { status: 404 }));
  }

  const [q] = await db
    .select({
      requestId: schema.questionFiles.requestId,
      name: schema.mediaFiles.originalName,
      storedPath: schema.mediaFiles.storedPath,
      mimeType: schema.mediaFiles.mimeType,
    })
    .from(schema.questionFiles)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.questionFiles.mediaFileId))
    .where(and(eq(schema.mediaFiles.id, id), isNull(schema.mediaFiles.deletedAt)))
    .limit(1);
  if (!q) return new Response("Not found", { status: 404 });
  const a = await authorizeRequestView(q.requestId);
  if (a instanceof Response) return a;
  return fileResponse({ storedPath: q.storedPath, mimeType: q.mimeType, downloadName: q.name }).catch(() => new Response("This file is missing on the server. Tell the library.", { status: 404 }));
}
