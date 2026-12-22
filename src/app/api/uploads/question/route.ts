import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { metaFrom, sameOrigin } from "@/lib/request-meta";
import { scanFile } from "@/lib/scan";
import { dataRoot, dirs, EXT_MIME, extOf, magicMatches, readHead, storeFile, uploadProblem } from "@/lib/storage";
import { QUESTION_MAX_FILES, QUESTION_MAX_MB, QUESTION_TYPES } from "@/lib/classroom/config";
import { logUpload } from "@/lib/classroom/limits";
import { getRequestById } from "@/lib/classroom/queries";
import { json } from "@/lib/classroom/upload-http";

export const dynamic = "force-dynamic";

/** Staff attach a question file (up to 3) to their own open request. multipart: requestId, file. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Cross-site request refused." }, 403);
  const actor = await getActor();
  if (!actor) return json({ error: "Please sign in again." }, 401);
  if (actor.role !== "staff") return json({ error: "You do not have access to this." }, 403);
  if (Number(req.headers.get("content-length") ?? "0") > (QUESTION_MAX_MB + 2) * 1024 * 1024) return json({ error: `Question files can be up to ${QUESTION_MAX_MB} MB.` }, 413);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const requestId = String(form?.get("requestId") ?? "");
  if (!(file instanceof File)) return json({ error: "Choose a file." }, 400);
  const full = await getRequestById(requestId);
  if (!full || !can.editRequest(actor, { staffId: full.req.staffId })) return json({ error: "You do not have access to this request." }, 403);
  if (full.req.status !== "open") return json({ error: "This request is closed, so its question can no longer change." }, 409);

  const meta = metaFrom(req.headers);
  const reject = async (status: number, error: string) => {
    await logUpload({ meta, kind: "question", requestId: full.req.id, actorUserId: actor.id, fileName: file.name, sizeBytes: file.size, result: "rejected", reason: error });
    return json({ error }, status);
  };
  const problem = uploadProblem({ fileName: file.name, sizeBytes: file.size, allowedTypes: QUESTION_TYPES, maxMb: QUESTION_MAX_MB });
  if (problem) return reject(422, problem);

  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.questionFiles)
    .innerJoin(schema.mediaFiles, eq(schema.mediaFiles.id, schema.questionFiles.mediaFileId))
    .where(and(eq(schema.questionFiles.requestId, full.req.id), isNull(schema.mediaFiles.deletedAt)));
  if (n >= QUESTION_MAX_FILES) return reject(409, `A request can have up to ${QUESTION_MAX_FILES} question files. Remove one first.`);

  const ext = extOf(file.name);
  const tmpDir = path.join(dataRoot(), "tmp", `q-${randomBytes(8).toString("hex")}`);
  const tmp = path.join(tmpDir, "file");
  await mkdir(tmpDir, { recursive: true });
  try {
    await writeFile(tmp, Buffer.from(await file.arrayBuffer()));
    if (!magicMatches(ext, await readHead(tmp, 16))) return reject(422, `${file.name} does not look like a real ${ext.toUpperCase()} file.`);
    const scan = await scanFile(tmp);
    if (!scan.ok) return reject(422, scan.reason);
    const stored = await storeFile(tmp, dirs.questionFiles(full.req.academicYear, full.dept.code, full.subject.code, full.req.code), `q${n + 1}`, ext);
    const [m] = await db
      .insert(schema.mediaFiles)
      .values({
        originalName: file.name.slice(0, 255),
        storedPath: stored.storedPath,
        mimeType: EXT_MIME[ext] ?? "application/octet-stream",
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedBy: actor.id,
        departmentId: full.dept.id,
        kind: "question",
        createdBy: actor.id,
      })
      .returning();
    await db.insert(schema.questionFiles).values({ requestId: full.req.id, mediaFileId: m.id, order: n });
    await logUpload({ meta, kind: "question", requestId: full.req.id, actorUserId: actor.id, fileName: file.name, sizeBytes: stored.sizeBytes, result: "accepted" });
    await audit({ actor, action: "request.question_file.add", targetType: "submission_request", targetId: full.req.id, departmentId: full.dept.id, ip: meta.ip, details: { name: file.name } });
    return json({ ok: true, id: m.id, name: file.name }, 201);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}
