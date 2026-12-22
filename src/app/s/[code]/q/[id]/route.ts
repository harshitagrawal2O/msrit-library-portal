import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getRequestByCode } from "@/lib/classroom/queries";
import { getStudentSession } from "@/lib/classroom/student-session";
import { fileResponse } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** A question file for a student: only with the signed cookie that proves an enrolled USN was entered for this code. */
export async function GET(_req: Request, ctx: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const full = await getRequestByCode(code);
  const session = full ? await getStudentSession(full.req.code) : null;
  if (!full || !session) return new Response("Enter your USN on the submission page first.", { status: 401 });
  const db = await getDb();
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.requestId, full.req.id), eq(schema.enrollments.usn, session.usn)))
    .limit(1);
  if (!enrolled) return new Response("Not allowed.", { status: 403 });
  const [q] = await db
    .select({ name: schema.mediaFiles.originalName, storedPath: schema.mediaFiles.storedPath, mimeType: schema.mediaFiles.mimeType })
    .from(schema.questionFiles)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.questionFiles.mediaFileId))
    .where(and(eq(schema.questionFiles.requestId, full.req.id), eq(schema.mediaFiles.id, id), isNull(schema.mediaFiles.deletedAt)))
    .limit(1);
  if (!q) return new Response("Not found", { status: 404 });
  return fileResponse({ storedPath: q.storedPath, mimeType: q.mimeType, downloadName: q.name, allowInline: false }).catch(() => new Response("This file is missing on the server.", { status: 404 }));
}
