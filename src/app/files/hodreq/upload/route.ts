import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { getActor } from "@/lib/auth/guards";
import { can } from "@/lib/permissions";
import { requestMeta, sameOrigin } from "@/lib/request-meta";
import { getSetting } from "@/lib/settings";
import { dirs } from "@/lib/storage";
import { getDepartment } from "@/lib/accounts/queries";
import { newShortId } from "@/lib/accounts/short-id";
import { acceptUpload, backWithNotice, precheck, safeBack } from "@/lib/accounts/uploads";

const MAX_ATTACHMENTS = 3;
const schemaIn = z.object({
  type: z.enum(["add_to_website", "buy_books", "publish_notice", "other"], { error: "Choose what the request is about." }),
  message: z.string().trim().min(5, "Write a few words about what you need.").max(5000, "The message is too long (5000 letters at most)."),
});

/** HOD-5: the head of a department sends a request to the librarian, with up to 3 attachments. Scope is the HOD's own department. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response("Forbidden", { status: 403 });
  const actor = await getActor();
  if (!actor || actor.user.mustChangePassword) return new Response("Please sign in.", { status: 401 });
  const fd = await req.formData();
  const back = safeBack(fd.get("back"), "/dashboard/hod/librarian-requests");
  const fail = (m: string) => backWithNotice(req, back, "error", m);

  const departmentId = actor.role === "hod" ? actor.departmentIds[0] : undefined;
  if (!departmentId || !can.createHodRequest(actor, departmentId)) return new Response("Forbidden", { status: 403 });
  const dept = await getDepartment(departmentId);
  if (!dept) return fail("Your department was not found.");

  const parsed = schemaIn.safeParse({ type: fd.get("type"), message: fd.get("message") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Please check the form.");

  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_ATTACHMENTS) return fail(`Attach at most ${MAX_ATTACHMENTS} files.`);
  const [allowedTypes, maxMb] = await Promise.all([getSetting("upload.allowedTypes"), getSetting("upload.maxMb")]);
  for (const f of files) {
    const problem = precheck(f, allowedTypes, maxMb);
    if (problem) return fail(`${f.name}: ${problem}`);
  }

  const meta = await requestMeta();
  const db = await getDb();
  const ids: string[] = [];
  for (const file of files) {
    const up = await acceptUpload({ file, relDir: dirs.hodRequests(dept.code), prefix: `request-${newShortId()}`, kind: "hod_request", departmentId: dept.id, actorId: actor.id, allowedTypes, maxMb, meta });
    if (!up.ok) {
      // nothing is half-sent: the files already accepted are marked deleted (kept on disk) and the request is not created
      for (const id of ids) await db.update(schema.mediaFiles).set({ deletedAt: new Date() }).where(eq(schema.mediaFiles.id, id));
      return fail(up.error);
    }
    ids.push(up.media.id);
  }
  const [row] = await db
    .insert(schema.hodRequests)
    .values({ departmentId: dept.id, type: parsed.data.type, message: parsed.data.message, attachments: ids, createdBy: actor.id })
    .returning();
  await audit({ actor, action: "hod_request.create", targetType: "hod_request", targetId: row.id, departmentId: dept.id, details: { type: row.type, attachments: ids.length }, ip: meta.ip });
  return backWithNotice(req, back, "ok", "Your request was sent to the librarian.");
}
