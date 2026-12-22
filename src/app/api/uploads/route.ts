import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { extOf } from "@/lib/storage";
import { metaFrom, sameOrigin } from "@/lib/request-meta";
import { CHUNK_BYTES } from "@/lib/classroom/config";
import { logUpload, uploadLimited } from "@/lib/classroom/limits";
import { getRequestByCode } from "@/lib/classroom/queries";
import { getStudentSession } from "@/lib/classroom/student-session";
import { checkFileList, createUploadSession } from "@/lib/classroom/uploads";
import { json } from "@/lib/classroom/upload-http";

export const dynamic = "force-dynamic";

const Body = z.object({
  code: z.string().regex(/^[A-Za-z0-9]{6,12}$/),
  files: z.array(z.object({ name: z.string().min(1).max(255), size: z.number().int().positive() })).min(1).max(20),
});

/** Start an upload: validates the whole file list and the deadline, then returns an upload id to send chunks to. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Cross-site request refused." }, 403);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "That request was not understood. Please reload the page." }, 400);
  const { files } = parsed.data;
  const code = parsed.data.code.toUpperCase();
  const meta = metaFrom(req.headers);

  const full = await getRequestByCode(code);
  if (!full) return json({ error: "This submission link was not found." }, 404);
  const session = await getStudentSession(code);
  if (!session) return json({ error: "Your session has ended. Open the link again and enter your USN." }, 401);
  const usn = session.usn;
  const base = { meta, requestId: full.req.id, usn, fileName: files.map((f) => f.name).join(", "), sizeBytes: files.reduce((a, f) => a + f.size, 0) };
  const rejected = async (status: number, error: string) => {
    await logUpload({ ...base, kind: "upload_start", result: "rejected", reason: error });
    return json({ error }, status);
  };

  const db = await getDb();
  const [enrolled] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.requestId, full.req.id), eq(schema.enrollments.usn, usn)))
    .limit(1);
  if (!enrolled) return rejected(403, "This USN isn't enrolled for this submission.");

  // STU-6: the deadline is checked when the upload STARTS
  const late = Date.now() > full.req.dueAt.getTime();
  if (full.req.status === "closed" || (late && full.req.latePolicy === "block")) {
    return rejected(403, "This submission is closed and is not accepting files.");
  }

  const problem = checkFileList(full, files);
  if (problem) return rejected(422, problem);

  const limited = await uploadLimited({ meta, requestId: full.req.id, usn });
  if (limited) return rejected(429, limited);

  const session2 = await createUploadSession({
    requestId: full.req.id,
    code,
    usn,
    startedAt: Date.now(),
    isLate: late,
    ip: meta.ip,
    userAgent: meta.userAgent,
    files: files.map((f) => ({ name: f.name, size: f.size, ext: extOf(f.name) })),
  });
  await logUpload({ ...base, kind: "upload_start", result: "accepted" });
  return json({ uploadId: session2.id, chunkBytes: CHUNK_BYTES, late, files: files.map((f, i) => ({ index: i, name: f.name, size: f.size, received: 0 })) }, 201);
}
