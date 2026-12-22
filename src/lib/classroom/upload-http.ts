import "server-only";
import { cookies } from "next/headers";
import { getDb, schema } from "@/db";
import { and, eq } from "drizzle-orm";
import { sameOrigin } from "@/lib/request-meta";
import { studentCookieName } from "./config";
import { getRequestById, type RequestFull } from "./queries";
import { readStudentToken } from "./student-session";
import { readUploadMeta, type UploadMeta } from "./uploads";

export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/**
 * Common checks for the chunk routes: same origin, a real upload id, and a signed student cookie for the request code
 * the upload belongs to whose USN is the USN the upload was started for. The upload id alone is never enough.
 */
export async function authUpload(req: Request, id: string, mutating: boolean): Promise<{ meta: UploadMeta; full: RequestFull } | Response> {
  if (mutating && !sameOrigin(req)) return json({ error: "Cross-site request refused." }, 403);
  const meta = await readUploadMeta(id);
  if (!meta) return json({ error: "This upload was not found. It may have expired. Please start again." }, 404);
  const session = readStudentToken((await cookies()).get(studentCookieName(meta.code))?.value, meta.code);
  if (!session || session.usn !== meta.usn) return json({ error: "Your session has ended. Open the link again and enter your USN." }, 401);
  const full = await getRequestById(meta.requestId);
  if (!full) return json({ error: "This submission no longer exists." }, 404);
  // the USN must still be enrolled (a teacher may have removed it)
  const db = await getDb();
  const [e] = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .where(and(eq(schema.enrollments.requestId, meta.requestId), eq(schema.enrollments.usn, meta.usn)))
    .limit(1);
  if (!e) return json({ error: "This USN isn't enrolled for this submission." }, 403);
  return { meta, full };
}
